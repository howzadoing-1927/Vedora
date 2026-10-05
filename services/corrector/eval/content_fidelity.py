"""Missing, wrong, and hallucination mass after stripping OCR wrapper tags."""

from __future__ import annotations

import re

from eval.metrics import canonicalize, edit_regions
from eval.ocr_pair_score import split_pages

_TAG_RE = re.compile(
    r"\[/?(?:TEXT|DIAGRAM)(?:\s+q=[^\]]*)?\]|\[(?:STRIKE|ENDSTRIKE|unclear)\]",
    re.IGNORECASE,
)
_MAX_CELLS = 8_000_000


def strip_wrappers(text: str) -> str:
    return _TAG_RE.sub(" ", text or "")


def _masses(ref: str, pred: str) -> dict[str, int]:
    regions = edit_regions(strip_wrappers(ref), strip_wrappers(pred), canonical=True)
    missing = wrong = hallucination = 0
    for region in regions:
        has_ref = bool(region.ref_text.strip())
        has_pred = bool(region.pred_text.strip())
        if has_ref and not has_pred:
            missing += region.size
        elif has_pred and not has_ref:
            hallucination += region.size
        else:
            wrong += region.size
    return {"missing": missing, "wrong": wrong, "hallucination": hallucination}


def content_masses(ref: str, pred: str) -> dict[str, int]:
    """Three content masses. Page-split when one alignment will not fit."""
    ref_c = canonicalize(strip_wrappers(ref))
    pred_c = canonicalize(strip_wrappers(pred))
    if len(ref_c) * len(pred_c) <= _MAX_CELLS:
        return _masses(ref, pred)
    ref_pages = split_pages(ref)
    pred_pages = split_pages(pred)
    if len(ref_pages) != len(pred_pages) or len(ref_pages) < 2:
        return _masses(ref, pred)
    total = {"missing": 0, "wrong": 0, "hallucination": 0}
    for ref_page, pred_page in zip(ref_pages, pred_pages):
        for key, value in _masses(ref_page, pred_page).items():
            total[key] += value
    return total
