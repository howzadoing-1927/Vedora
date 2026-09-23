"""Tests for the deterministic OCR error classifier.

Covers per-category labeling, the partition/accounting invariant, totality,
determinism, precedence, and negative (no-error) guards.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from eval.metrics import canonicalize, edit_regions, levenshtein  # noqa: E402
from eval.ocr_error_classify import (  # noqa: E402
    ALL_CATEGORIES,
    Category,
    category_counts,
    category_set,
    classify,
)


# --- per-category unit tests ---

def test_glyph_misread_1_vs_l():
    assert category_set("x = 1", "x = l") == {Category.GLYPH_MISREAD}


def test_glyph_misread_o_vs_zero():
    assert category_set("a0", "ao") == {Category.GLYPH_MISREAD}


def test_sign_flip():
    assert category_set("2a + 3b", "2a - 3b") == {Category.SIGN_FLIP}


def test_digit_misread():
    assert category_set("total = 42", "total = 47") == {Category.DIGIT}


def test_dropped_content():
    assert category_set("line one\nline two", "line one") == {Category.DROPPED}


def test_hallucinated_content():
    assert category_set("ans 5", "ans 5 = 5") == {Category.HALLUCINATION}


def test_strike_block():
    assert category_set("keep [STRIKE]bad[ENDSTRIKE] good", "keep good") == {Category.STRIKE}


def test_diagram_block():
    assert category_set("P[DIAGRAM]XYZ[/DIAGRAM]Q", "PQ") == {Category.DIAGRAM_TEXT}


def test_fraction_regrouping():
    assert category_set(r"\frac{a}{b}", "a/b") == {Category.FRACTION_GROUPING}


def test_generic_other():
    assert category_set("hello", "h3llo") == {Category.OTHER}


# --- precedence ---

def test_digit_inside_strike_is_strike_not_digit():
    """A digit change inside a struck span is a strike-handling issue."""
    labels = category_set("[STRIKE]12[ENDSTRIKE]", "[STRIKE]13[ENDSTRIKE]")
    assert labels == {Category.STRIKE}


def test_digit_inside_fraction_stays_digit():
    """A digit inside a fraction argument is a digit misread, not regrouping."""
    assert category_set(r"\frac{1}{2}", r"\frac{1}{3}") == {Category.DIGIT}


# --- properties (no labels needed) ---

_SAMPLES = [
    ("x = 1", "x = l"),
    ("2a + 3b", "2a - 3b"),
    ("total = 42", "total = 47"),
    ("line one\nline two", "line one"),
    ("ans 5", "ans 5 = 5"),
    ("keep [STRIKE]bad[ENDSTRIKE] good", "keep good"),
    ("P[DIAGRAM]XYZ[/DIAGRAM]Q", "PQ"),
    (r"\frac{a}{b}", "a/b"),
    ("hello", "h3llo"),
    (r"\[ x=y+1 \]", r"$$ x=y+1 $$"),
]


def test_totality_every_region_labeled_in_taxonomy():
    for ref, pred in _SAMPLES:
        for labeled in classify(ref, pred):
            assert labeled.category in ALL_CATEGORIES, (ref, pred, labeled)


def test_accounting_partition_sums_to_edit_distance():
    """Per-category mass must sum to the total Levenshtein distance."""
    for ref, pred in _SAMPLES:
        expected = levenshtein(canonicalize(ref), canonicalize(pred))
        assert sum(category_counts(ref, pred).values()) == expected, (ref, pred)


def test_classification_is_deterministic():
    for ref, pred in _SAMPLES:
        assert classify(ref, pred) == classify(ref, pred)


# --- negative guards ---

def test_delimiter_equivalent_has_no_errors():
    assert category_set(r"\[ x=y+1 \]", r"$$ x=y+1 $$") == set()
    assert classify(r"\begin{equation*}x=y+1\end{equation*}", r"\(x=y+1\)") == []


def test_identical_has_no_errors():
    assert classify("abc", "abc") == []
    assert category_counts("abc", "abc") == {}
