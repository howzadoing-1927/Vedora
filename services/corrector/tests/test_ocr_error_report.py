"""Tests for the (ref, pred) pair scorer / report."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from eval.ocr_errors.report import score_pair  # noqa: E402


def test_score_pair_perfect_when_delimiter_equivalent():
    result = score_pair(r"\[ x=y+1 \]", r"$$ x=y+1 $$")
    assert result["canonical_cer"] == 0.0
    assert result["category_mass"] == {}
    assert result["categories"] == []


def test_score_pair_reports_cer_and_category_mass():
    # canonical ref "2a + 3b" (7 chars); one sign flip.
    result = score_pair("2a + 3b", "2a - 3b")
    assert result["edit_distance"] == 1
    assert result["ref_chars"] == 7
    assert result["canonical_cer"] == 1 / 7
    assert result["category_mass"] == {"sign_flip": 1}
    assert result["categories"] == ["sign_flip"]


def test_score_pair_accounting_holds():
    ref = "line one\nline two 42"
    pred = "line one 47"
    result = score_pair(ref, pred)
    assert sum(result["category_mass"].values()) == result["edit_distance"]


def test_raw_cer_ge_canonical_for_delimiter_noise():
    # Different delimiters inflate raw CER but canonical CER is 0.
    result = score_pair(r"\[a\]", r"$$a$$")
    assert result["raw_cer"] > 0.0
    assert result["canonical_cer"] == 0.0
