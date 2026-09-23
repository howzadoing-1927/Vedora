"""Gate: the deterministic classifier must reproduce the human-labeled corpus."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from eval.ocr_error_classify import ALL_CATEGORIES, Category  # noqa: E402
from eval.ocr_errors.run_ocr_error_eval import accuracy, confusion, evaluate_all  # noqa: E402


def test_all_fixtures_match_expected_labels():
    results = evaluate_all()
    mismatches = {
        name: r for name, r in results.items() if not r["match"]
    }
    assert not mismatches, f"classifier disagreed with labels on: {mismatches}"
    assert accuracy(results) == 1.0


def test_expected_labels_are_valid_categories():
    results = evaluate_all()
    for name, r in results.items():
        for label in r["expected"]:
            assert label in ALL_CATEGORIES, (name, label)


def test_no_false_positives_or_negatives_per_category():
    stats = confusion(evaluate_all())
    for cat, s in stats.items():
        assert s["fp"] == 0, (cat, s)
        assert s["fn"] == 0, (cat, s)


def test_corpus_exercises_core_categories():
    results = evaluate_all()
    seen: set[str] = set()
    for r in results.values():
        seen.update(r["expected"])
    core = {
        Category.GLYPH_MISREAD,
        Category.SIGN_FLIP,
        Category.DIGIT,
        Category.DROPPED,
        Category.HALLUCINATION,
        Category.STRIKE,
        Category.DIAGRAM_TEXT,
        Category.FRACTION_GROUPING,
        Category.OTHER,
    }
    missing = core - seen
    assert not missing, f"corpus does not exercise: {missing}"
