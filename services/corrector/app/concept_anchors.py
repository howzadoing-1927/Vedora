"""Place [[c0]] markers in a solution without changing the prose."""

from __future__ import annotations

import logging
import re

from pydantic import BaseModel, ConfigDict

from app.llm import solver_deployment, structured
from app.utils import format_prompt_template

logger = logging.getLogger(__name__)

MARKER_RE = re.compile(r"\[\[c(\d+)\]\]")

_PLACE_PROMPT = """Insert concept markers into this solution. Do not change any other text.

Concepts, in order:
{concept_list}

Rules:
- Immediately after the sentence or display equation where concept 0 is used, insert [[c0]]. Use [[c1]], [[c2]], and so on, in the same order.
- Insert each marker once, at the moment that concept is applied.
- Do not add, delete, or reword any other character.
- Do not put the markers in a list at the end.

Solution:
{solution}

Return JSON with a single "solution" field.
"""


class MarkerPlacement(BaseModel):
    model_config = ConfigDict(extra="forbid")

    solution: str = ""


def strip_concept_markers(text: str) -> str:
    cleaned = MARKER_RE.sub("", text or "")
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    cleaned = re.sub(r"[ \t]+\n", "\n", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def markers_cover(text: str, count: int) -> bool:
    if count <= 0:
        return True
    found = {int(match) for match in MARKER_RE.findall(text or "")}
    return all(index in found for index in range(count))


def prose_unchanged(original: str, marked: str) -> bool:
    return strip_concept_markers(original) == strip_concept_markers(marked)


def accept_placement(original: str, marked: str, concept_count: int) -> str | None:
    """Keep a placement only when the prose is identical and every marker is present."""
    if concept_count <= 0:
        return (original or "").strip()
    candidate = (marked or "").strip()
    if not candidate:
        return None
    if not prose_unchanged(original, candidate):
        return None
    if not markers_cover(candidate, concept_count):
        return None
    return candidate


def transplant_markers(original: str, marked: str, concept_count: int) -> str | None:
    """Copy markers onto the original prose. Ignore a few stray punctuation edits."""
    accepted = accept_placement(original, marked, concept_count)
    if accepted:
        return accepted
    if concept_count <= 0 or not markers_cover(marked, concept_count):
        return None
    token = re.compile(r"\[\[c\d+\]\]")
    result: list[str] = []
    oi = 0
    i = 0
    stray = 0
    orig = original or ""
    while i < len(marked):
        match = token.match(marked, i)
        if match:
            result.append(match.group())
            i = match.end()
            continue
        if marked[i].isspace():
            i += 1
            continue
        while oi < len(orig) and orig[oi].isspace():
            result.append(orig[oi])
            oi += 1
        if oi < len(orig) and orig[oi] == marked[i]:
            result.append(orig[oi])
            oi += 1
            i += 1
            continue
        if marked[i] in ".,;:" and stray < 3:
            stray += 1
            i += 1
            continue
        return None
    result.append(orig[oi:])
    placed = "".join(result).strip()
    if not prose_unchanged(original, placed) or not markers_cover(placed, concept_count):
        return None
    return placed


def render_placement_prompt(solution: str, concepts: list[tuple[str, str]]) -> str:
    lines = [
        f"{index}. {name}: {why}" if why else f"{index}. {name}"
        for index, (name, why) in enumerate(concepts)
    ]
    return format_prompt_template(
        _PLACE_PROMPT,
        concept_list="\n".join(lines),
        solution=strip_concept_markers(solution),
    )


async def anchor_concepts(solution: str, concepts: list[tuple[str, str]]) -> str:
    """Insert one marker per concept. If the model rewrites the prose, keep the original."""
    original = (solution or "").strip()
    count = len(concepts)
    if count <= 0 or not original:
        return original
    if markers_cover(original, count) and prose_unchanged(original, original):
        return original
    prompt = render_placement_prompt(original, concepts)
    deployment, api_version = solver_deployment()
    for _attempt in range(2):
        try:
            output = await structured(
                prompt,
                MarkerPlacement,
                deployment=deployment,
                api_version=api_version,
            )
        except Exception:
            logger.exception("concept marker placement failed")
            continue
        accepted = transplant_markers(original, getattr(output, "solution", ""), count)
        if accepted:
            return accepted
        logger.warning("concept marker placement rewrote the solution; retrying")
    return strip_concept_markers(original)
