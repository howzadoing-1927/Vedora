"""Hindi answer-sheet slicing. Used only when the worksheet language is hi and the subject is not physics.

English ``slice_answer_sheet`` stays the path for every other sheet. This module
runs that slicer first (so tagged ``q=`` blocks keep their English slices) and
fills only empty question keys from प्रश्न / उत्तर / प्र and (क)–(च) headers.
"""

from __future__ import annotations

import re

from app.answer_slicer import (
    _accept_parent,
    _canonical_subpart_key,
    _credit_key_for_slice,
    _max_parent_number,
    _parent_int,
    slice_answer_sheet,
)
from app.schemas import ExtractedQuestion
from app.utils import normalize_question_number

_HI_LABEL = r"(?:प्रश्न|उत्तर|प्र)"
_HI_NUMBERED_SUBPART_RE = re.compile(
    rf"(?:^|\n)\s*(?:{_HI_LABEL}\s*[:.\-–]?\s*)?"
    r"(?<!\d)(?P<parent>\d+)(?!\d)\s*[\.\):]?\s*"
    r"\(\s*(?P<paren>[कखगघङच])\s*\)"
)
_HI_SIMPLE_HEADER_RE = re.compile(
    rf"(?:^|\n)\s*{_HI_LABEL}\s*[:.\-–]?\s*(?<!\d)(?P<parent>\d+)(?!\d)\s*[\.\):]?"
)
_HI_BARE_SUBPART_RE = re.compile(
    r"(?:^|\n)\s*\(\s*(?P<paren>[कखगघङच])\s*\)"
)


def _span_overlaps(span: tuple[int, int], spans: list[tuple[int, int]]) -> bool:
    start, end = span
    return any(start < other_end and end > other_start for other_start, other_end in spans)


def _hindi_headers(
    text: str,
    *,
    max_parent: int | None,
) -> list[tuple[int, int, str]]:
    """Return (start, content_start, key) for Hindi answer headers, in reading order."""
    if not text:
        return []
    headers: list[tuple[int, int, str]] = []
    occupied: list[tuple[int, int]] = []
    for match in _HI_NUMBERED_SUBPART_RE.finditer(text):
        parent = match.group("parent")
        if not _accept_parent(parent, max_parent):
            continue
        span = (match.start(), match.end())
        if _span_overlaps(span, occupied):
            continue
        headers.append(
            (match.start(), match.end(), _canonical_subpart_key(parent, match.group("paren")))
        )
        occupied.append(span)
    for match in _HI_SIMPLE_HEADER_RE.finditer(text):
        parent = match.group("parent")
        if not _accept_parent(parent, max_parent):
            continue
        span = (match.start(), match.end())
        if _span_overlaps(span, occupied):
            continue
        headers.append((match.start(), match.end(), normalize_question_number(parent)))
        occupied.append(span)
    headers.sort(key=lambda item: item[0])
    bare: list[tuple[int, int, str]] = []
    for match in _HI_BARE_SUBPART_RE.finditer(text):
        span = (match.start(), match.end())
        if _span_overlaps(span, occupied):
            continue
        previous = [item for item in headers if item[0] < match.start()]
        if not previous:
            continue
        parent_n = _parent_int(previous[-1][2])
        if parent_n is None or not _accept_parent(str(parent_n), max_parent):
            continue
        bare.append((match.start(), match.end(), f"{parent_n}{match.group('paren')}"))
        occupied.append(span)
    headers.extend(bare)
    headers.sort(key=lambda item: item[0])
    return headers


def _slice_hindi_headers(
    ocr_text: str,
    questions: list[ExtractedQuestion],
) -> dict[str, str]:
    question_keys = {normalize_question_number(q.questionNumber) for q in questions}
    headers = _hindi_headers(ocr_text, max_parent=_max_parent_number(questions))
    if not headers:
        return {}
    slices: dict[str, str] = {}
    for index, (_start, content_start, key) in enumerate(headers):
        end = headers[index + 1][0] if index + 1 < len(headers) else len(ocr_text)
        chunk = ocr_text[content_start:end].strip()
        if not chunk:
            continue
        credited = _credit_key_for_slice(key, question_keys)
        if credited is None:
            continue
        credit_key, prefix = credited
        chunk = f"{prefix}{chunk}" if prefix else chunk
        if credit_key in slices:
            slices[credit_key] = f"{slices[credit_key]}\n{chunk}"
        else:
            slices[credit_key] = chunk
    return slices


def slice_hindi_answer_sheet(
    ocr_text: str,
    questions: list[ExtractedQuestion],
) -> dict[str, str]:
    """English slices first; Hindi headers fill only keys the English slicer left empty."""
    if not ocr_text or not ocr_text.strip():
        return {}
    english = slice_answer_sheet(ocr_text, questions)
    hindi = _slice_hindi_headers(ocr_text, questions)
    if not hindi:
        return english
    merged = dict(english)
    for key, chunk in hindi.items():
        if chunk.strip() and not (merged.get(key) or "").strip():
            merged[key] = chunk
    return merged
