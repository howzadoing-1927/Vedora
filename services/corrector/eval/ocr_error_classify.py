"""Deterministic (non-LLM) classifier for raw answer-sheet OCR errors.

Given a ground-truth transcription and the OCR output, it aligns them into
edit regions (``eval.metrics.edit_regions``) and labels each region with one
category from a fixed taxonomy, reusing the detectors already used by the
runtime fidelity guard (``app.fidelity_guard``) so the eval and the pipeline
agree on what a "glyph confusion" or "sign flip" is.

Classification is *context-aware*: character-level alignment fragments a
marker or fraction block into several regions (incidental shared letters), so
each region is labeled using the full canonical strings + its offset, not just
the region-local text. That way every fragment inside a ``[DIAGRAM]…[/DIAGRAM]``
or ``\\frac{…}{…}`` span is attributed to that structural cause instead of
leaking into ``dropped``/``other``.

The classifier is a partition: every non-equal edit region gets exactly one
label, so per-category error *mass* (summed region sizes) equals the total
edit distance. It is intentionally conservative — anything it cannot
confidently attribute is ``other`` (the bucket an LLM judge would triage). Its
correctness is verified two ways: deterministic unit/property tests, and a
human-labeled fixture corpus scored with a confusion matrix
(``eval/ocr_errors``).
"""

from __future__ import annotations

from dataclasses import dataclass

from eval.metrics import EditRegion, canonicalize, edit_regions

# Reuse the runtime fidelity detectors so eval and pipeline share definitions.
from app.fidelity_guard import (
    _CONFUSABLE_PAIRS,
    _count_signed_atoms,
    _flip_sign_atom,
)


class Category:
    """Fixed error taxonomy. ``other`` is the explicit catch-all."""

    GLYPH_MISREAD = "glyph_misread"
    SIGN_FLIP = "sign_flip"
    FRACTION_GROUPING = "fraction_grouping"
    STRIKE = "strike"
    DIAGRAM_TEXT = "diagram_text"
    DROPPED = "dropped"
    HALLUCINATION = "hallucination"
    DIGIT = "digit"
    FORMATTING = "formatting"
    OTHER = "other"


ALL_CATEGORIES: frozenset[str] = frozenset(
    {
        Category.GLYPH_MISREAD,
        Category.SIGN_FLIP,
        Category.FRACTION_GROUPING,
        Category.STRIKE,
        Category.DIAGRAM_TEXT,
        Category.DROPPED,
        Category.HALLUCINATION,
        Category.DIGIT,
        Category.FORMATTING,
        Category.OTHER,
    }
)

# Precedence, highest first. Markers win over content because a digit change
# *inside* a struck-out span is a strike-handling issue, not a digit misread;
# fraction structure wins over dropped/other so brace fragments of a regrouped
# fraction are not mislabeled as dropped text.
PRECEDENCE: tuple[str, ...] = (
    Category.STRIKE,
    Category.DIAGRAM_TEXT,
    Category.FRACTION_GROUPING,
    Category.DROPPED,
    Category.HALLUCINATION,
    Category.SIGN_FLIP,
    Category.GLYPH_MISREAD,
    Category.DIGIT,
    Category.OTHER,
)

_STRIKE_SPANS = (("[STRIKE]", "[ENDSTRIKE]"),)
_DIAGRAM_TEXT_SPANS = (("[DIAGRAM]", "[/DIAGRAM]"), ("[TEXT]", "[/TEXT]"))

# Confusable single-letter/glyph pairs, as order-independent pairs.
_CONFUSABLE_SET: frozenset[frozenset[str]] = frozenset(
    frozenset((a.lower(), b.lower())) for a, b in _CONFUSABLE_PAIRS
)


@dataclass(frozen=True)
class LabeledError:
    region: EditRegion
    category: str


def _tag_spans(full: str, open_tok: str, close_tok: str) -> list[tuple[int, int]]:
    """Char spans covered by open_tok..close_tok (inclusive), case-insensitive."""
    upper = full.upper()
    o_tok = open_tok.upper()
    c_tok = close_tok.upper()
    spans: list[tuple[int, int]] = []
    i = 0
    while True:
        o = upper.find(o_tok, i)
        if o < 0:
            break
        c = upper.find(c_tok, o + len(o_tok))
        if c < 0:
            spans.append((o, len(full)))
            break
        end = c + len(c_tok)
        spans.append((o, end))
        i = end
    return spans


def _frac_spans(full: str) -> list[tuple[int, int]]:
    """Char spans of ``\\frac{..}{..}`` (best-effort balanced-brace scan)."""
    spans: list[tuple[int, int]] = []
    i = 0
    while True:
        f = full.find("\\frac", i)
        if f < 0:
            break
        k = f + len("\\frac")
        groups = 0
        end = k
        while groups < 2 and k < len(full):
            ch = full[k]
            if ch == "{":
                depth = 1
                k += 1
                while k < len(full) and depth > 0:
                    if full[k] == "{":
                        depth += 1
                    elif full[k] == "}":
                        depth -= 1
                    k += 1
                groups += 1
                end = k
            elif ch == " ":
                k += 1
            else:
                break
        end = max(end, f + len("\\frac"))
        spans.append((f, end))
        i = end
    return spans


def _overlaps(start: int, length: int, spans: list[tuple[int, int]]) -> bool:
    end = start + max(length, 1)  # zero-length (pure insert) still tests its point
    return any(not (end <= s or start >= e) for s, e in spans)


def _is_sign_flip(ref_stripped: str, pred_stripped: str, ref_text: str, pred_text: str) -> bool:
    signs = {"+", "-"}
    if ref_stripped in signs and pred_stripped in signs and ref_stripped != pred_stripped:
        return True
    # Secondary: a signed atom (a+bx) whose sign-flipped form appears on the
    # other side (reuses the fidelity guard's atom detector).
    try:
        ref_atoms = _count_signed_atoms(ref_text)
        pred_atoms = _count_signed_atoms(pred_text)
    except Exception:
        return False
    for atom in ref_atoms:
        flipped = _flip_sign_atom(atom)
        if flipped and flipped in pred_atoms:
            return True
    return False


def _looks_like_fraction(region_ref: str, region_pred: str, frac_context: bool) -> bool:
    both = region_ref + "\x00" + region_pred
    if "\\frac" in both:
        return True
    has_struct = any(ch in both for ch in "{}/")
    return has_struct and frac_context


def classify_region(region: EditRegion, full_ref: str, full_pred: str) -> str:
    """Label one edit region using full-string context. Returns an ALL_CATEGORIES value."""
    r = region.ref_text
    p = region.pred_text
    rs = r.strip()
    ps = p.strip()

    # --- structural spans (context-aware) ---
    ref_strike = [s for tok in _STRIKE_SPANS for s in _tag_spans(full_ref, *tok)]
    pred_strike = [s for tok in _STRIKE_SPANS for s in _tag_spans(full_pred, *tok)]
    if _overlaps(region.ref_start, len(r), ref_strike) or _overlaps(
        region.pred_start, len(p), pred_strike
    ):
        return Category.STRIKE

    ref_dt = [s for tok in _DIAGRAM_TEXT_SPANS for s in _tag_spans(full_ref, *tok)]
    pred_dt = [s for tok in _DIAGRAM_TEXT_SPANS for s in _tag_spans(full_pred, *tok)]
    if _overlaps(region.ref_start, len(r), ref_dt) or _overlaps(
        region.pred_start, len(p), pred_dt
    ):
        return Category.DIAGRAM_TEXT

    frac_context = ("\\frac" in full_ref) or ("\\frac" in full_pred)
    if _looks_like_fraction(r, p, frac_context):
        # Only when the region itself carries fraction structure, so a digit
        # inside a fraction argument is still a digit error, not "grouping".
        return Category.FRACTION_GROUPING

    if ps == "" and rs != "":
        return Category.DROPPED
    if rs == "" and ps != "":
        return Category.HALLUCINATION
    if _is_sign_flip(rs, ps, r, p):
        return Category.SIGN_FLIP
    if len(rs) == 1 and len(ps) == 1 and frozenset((rs.lower(), ps.lower())) in _CONFUSABLE_SET:
        return Category.GLYPH_MISREAD
    if rs and ps and rs.isdigit() and ps.isdigit():
        return Category.DIGIT
    return Category.OTHER


def classify(ref: str, pred: str) -> list[LabeledError]:
    """Classify every edit region between canonicalized ref and pred."""
    cref = canonicalize(ref)
    cpred = canonicalize(pred)
    regions = edit_regions(cref, cpred, canonical=False)
    return [
        LabeledError(region=region, category=classify_region(region, cref, cpred))
        for region in regions
    ]


def category_counts(ref: str, pred: str) -> dict[str, int]:
    """Per-category tally of edit-region *sizes* (character-edit mass)."""
    counts: dict[str, int] = {}
    for labeled in classify(ref, pred):
        counts[labeled.category] = counts.get(labeled.category, 0) + labeled.region.size
    return counts


def category_set(ref: str, pred: str) -> set[str]:
    """The set of error categories present (robust to alignment fragmentation)."""
    return {labeled.category for labeled in classify(ref, pred)}
