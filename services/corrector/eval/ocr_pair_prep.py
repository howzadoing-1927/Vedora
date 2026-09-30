"""Pair human-checked answer-sheet OCR with the pipeline OCR and normalize both.

The human file is the ground truth. This module does not change the ink.
It only:

* pairs ``*+OCR.md`` (prediction) with the other ``.md`` in the same folder
* drops the shared markdown preamble through the first ``---`` line
* rewrites strike closers to ``[ENDSTRIKE]``
* runs :func:`eval.metrics.canonicalize` for the scoring form

Originals are never written. Callers store the readable and canonical copies.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from eval.metrics import canonicalize

# Folders in the external accuracy pack, in reading order.
PAPER_IDS: dict[str, str] = {
    "1 Amit Sir Differentiation": "amit-sir",
    "2 Board Topper Class 10": "board-topper",
    "3 OS CorrectorTest Class 6": "os-corrector-test",
}

_PREAMBLE_MARK = "---"
_CLOSER_RE = re.compile(r"\[(?:UNSTRIKE|/ENDSTRIKE|/STRIKE)\]")
_STRIKE_OPEN_RE = re.compile(r"\[STRIKE\]")
_FILE_BANNER_RE = re.compile(r"^File \d+:", re.MULTILINE)
_BAD_CLOSER_RE = re.compile(r"\[(?:UNSTRIKE|/ENDSTRIKE|/STRIKE)\]")


@dataclass(frozen=True)
class SheetPair:
    paper: str
    sheet: str
    folder: Path
    pdf: Path | None
    pred: Path
    ref: Path


@dataclass(frozen=True)
class PreparedSide:
    readable: str
    canonical: str
    preamble_stripped: bool
    closers_aliased: int
    strike_openers: int


def strip_preamble(text: str) -> tuple[str, bool]:
    """Drop the shared header through the first line that is exactly ``---``.

    Returns the body and whether a preamble marker was found. When the marker
    is missing the text is returned unchanged so a transcription is not cut.
    """
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = normalized.split("\n")
    for index, line in enumerate(lines):
        if line.strip() == _PREAMBLE_MARK:
            body = "\n".join(lines[index + 1 :]).lstrip("\n")
            return body, True
    return normalized, False


def alias_strike_closers(text: str) -> tuple[str, int]:
    """Map ``[UNSTRIKE]``, ``[/STRIKE]``, and ``[/ENDSTRIKE]`` to ``[ENDSTRIKE]``.

    ``[STRIKE]`` and the text inside a span are left as written.
    """
    return _CLOSER_RE.subn("[ENDSTRIKE]", text)


def strike_opener_count(text: str) -> int:
    return len(_STRIKE_OPEN_RE.findall(text))


def prepare_side(text: str) -> PreparedSide:
    """Preamble strip, then strike-closer alias, then canonical form."""
    body, stripped = strip_preamble(text)
    readable, aliased = alias_strike_closers(body)
    canonical = canonicalize(readable)
    return PreparedSide(
        readable=readable,
        canonical=canonical,
        preamble_stripped=stripped,
        closers_aliased=aliased,
        strike_openers=strike_opener_count(readable),
    )


def discover_pairs(root: Path) -> tuple[list[SheetPair], list[str]]:
    """Pair each student folder. Problems are returned as notes, not guesses."""
    pairs: list[SheetPair] = []
    problems: list[str] = []
    for paper_name, paper_id in PAPER_IDS.items():
        paper_dir = root / paper_name
        if not paper_dir.is_dir():
            problems.append(f"missing paper folder: {paper_name}")
            continue
        student_dirs = sorted(path for path in paper_dir.iterdir() if path.is_dir())
        if not student_dirs:
            problems.append(f"no student folders in {paper_name}")
        for folder in student_dirs:
            pair, problem = _pair_folder(paper_id, folder)
            if problem:
                problems.append(problem)
            if pair is not None:
                pairs.append(pair)
    return pairs, problems


def _pair_folder(paper_id: str, folder: Path) -> tuple[SheetPair | None, str | None]:
    markdown = sorted(path for path in folder.iterdir() if path.suffix == ".md")
    preds = [path for path in markdown if path.name.endswith("+OCR.md")]
    refs = [path for path in markdown if path not in preds]
    pdfs = sorted(path for path in folder.iterdir() if path.suffix == ".pdf")
    label = f"{paper_id}/{folder.name}"
    if len(preds) != 1 or len(refs) != 1:
        return None, (
            f"{label}: expected one *+OCR.md and one other .md, "
            f"found pred={[p.name for p in preds]} ref={[p.name for p in refs]}"
        )
    pdf = pdfs[0] if len(pdfs) == 1 else None
    if len(pdfs) != 1:
        # Still pair the text. The note is recorded by the caller via a warning
        # only when the pdf is missing or duplicated; pairing itself is valid.
        pass
    return (
        SheetPair(
            paper=paper_id,
            sheet=folder.name,
            folder=folder,
            pdf=pdf,
            pred=preds[0],
            ref=refs[0],
        ),
        None if len(pdfs) == 1 else f"{label}: expected one pdf, found {[p.name for p in pdfs]}",
    )


def readable_problems(text: str, *, require_file_banner: bool) -> list[str]:
    """Checks for one readable (pre-canonical) side."""
    problems: list[str] = []
    if text.lstrip().startswith("#"):
        problems.append("still starts with a markdown heading")
    if "Correct the OCR below" in text:
        problems.append("preamble instruction still present")
    if _BAD_CLOSER_RE.search(text):
        problems.append("nonstandard strike closer still present")
    if require_file_banner and not _FILE_BANNER_RE.search(text):
        problems.append("File N: banner missing")
    return problems
