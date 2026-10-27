"""Canonical subject → corrector prompt pack.

Stored class subjects are math | science | physics. Science classes (6–10)
upload Physics papers, so they share the Physics pack.
"""

from __future__ import annotations

from typing import Literal, Optional

CorrectorSubject = Literal["math", "physics", "chemistry"]


def normalize_subject(value: str | None) -> str | None:
    lower = (value or "").strip().lower()
    if not lower:
        return None
    if lower in {"math", "maths", "mathematics"}:
        return "math"
    if lower == "science":
        return "science"
    if lower == "physics":
        return "physics"
    if lower in {"chemistry", "chem"}:
        return "chemistry"
    return None


def corrector_subject(value: Optional[str] = None) -> CorrectorSubject:
    """Prompt pack id. Omitted/unknown defaults to math so legacy clients are unchanged.

    Biology uses the chemistry pack until a biology pack exists.
    """
    raw = (value or "").strip().lower()
    if raw in {"biology", "bio"}:
        return "chemistry"
    canonical = normalize_subject(value)
    if canonical == "chemistry":
        return "chemistry"
    if canonical in {"science", "physics"}:
        return "physics"
    return "math"


def marking_subject_for_stream(stream: str | None) -> CorrectorSubject:
    """Corrector pack for one Science question. Biology uses chemistry until its own pack exists."""
    value = (stream or "").strip().lower()
    if value == "physics":
        return "physics"
    if value in {"chemistry", "biology"}:
        return "chemistry"
    raise ValueError(f"Unknown science stream: {stream}")


def uses_physics_pipeline(value: Optional[str] = None) -> bool:
    """True when answer-sheet OCR, recrop, and grading should use the physics pack."""
    return corrector_subject(value) == "physics"
