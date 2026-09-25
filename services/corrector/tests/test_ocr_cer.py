"""Tests for canonicalization, CER, and the edit-region alignment."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from eval.metrics import (  # noqa: E402
    canonicalize,
    character_error_rate,
    edit_regions,
    levenshtein,
)


def test_delimiter_forms_canonicalize_equal():
    """The same math in different LaTeX delimiters must collapse to one form."""
    a = canonicalize(r"\[ x=y+1 \]")
    b = canonicalize(r"\begin{equation*} x=y+1 \end{equation*}")
    c = canonicalize(r"$$ x=y+1 $$")
    assert a == b == c == "x=y+1"


def test_cer_zero_for_delimiter_equivalent():
    assert character_error_rate(r"\[ x=y+1 \]", r"$$ x=y+1 $$") == 0.0


def test_cer_identical_is_zero():
    assert character_error_rate("hello world", "hello world") == 0.0
    assert character_error_rate("", "") == 0.0


def test_cer_substitution_value():
    # canonical ref "x=1" (3 chars); one substitution 1->l.
    assert character_error_rate("x=1", "x=l") == 1 / 3


def test_cer_deletion_value():
    # ref "x=y+1" (5 chars) -> "x=y" drops "+1" = 2 deletions.
    assert character_error_rate("x=y+1", "x=y") == 2 / 5


def test_dfrac_and_left_right_normalized():
    assert canonicalize(r"\dfrac{a}{b}") == canonicalize(r"\frac{a}{b}")
    assert canonicalize(r"\left( a \right)") == "( a )"


def test_normalization_preserves_line_structure():
    assert canonicalize("line one\n\n  line   two  ") == "line one\nline two"


def test_alignment_accounting_equals_levenshtein():
    """Sum of edit-region sizes must equal the Levenshtein distance (canonical)."""
    pairs = [
        ("x = 1", "x = l"),
        ("2a + 3b", "2a - 3b"),
        ("line one\nline two", "line one"),
        (r"\frac{a}{b}", "a/b"),
        ("ans 5", "ans 5 = 5"),
        ("hello", "h3llo"),
        ("", "abc"),
        ("abc", ""),
    ]
    for ref, pred in pairs:
        regions = edit_regions(ref, pred)
        total = sum(r.size for r in regions)
        assert total == levenshtein(canonicalize(ref), canonicalize(pred)), (ref, pred)


def test_alignment_is_deterministic():
    ref = "keep [STRIKE]bad[ENDSTRIKE] good"
    pred = "keep good"
    assert edit_regions(ref, pred) == edit_regions(ref, pred)


def test_no_regions_when_equal():
    assert edit_regions("abc", "abc") == []
