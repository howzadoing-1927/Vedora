#!/usr/bin/env python3
"""Score the deterministic OCR error classifier against a human-labeled corpus.

Each fixture in ``fixtures.json`` is ``{ref, pred, expected_labels}`` where
``expected_labels`` is the multiset of categories a human assigned to the edit
regions between the ground-truth transcription and the OCR output. This runner
compares the classifier's labels to those and reports a per-category confusion
matrix + precision/recall, which is how we verify the (non-LLM) classifier is
actually correct rather than merely running.

Usage::

    cd services/corrector
    PYTHONPATH=. python eval/ocr_errors/run_ocr_error_eval.py
    PYTHONPATH=. pytest tests/test_ocr_error_eval.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from eval.ocr_error_classify import ALL_CATEGORIES, classify  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures.json"


def _predicted_labels(ref: str, pred: str) -> list[str]:
    return [labeled.category for labeled in classify(ref, pred)]


def evaluate_all() -> dict[str, dict]:
    cases = json.loads(FIXTURES.read_text(encoding="utf-8"))
    results: dict[str, dict] = {}
    for case in cases:
        predicted = _predicted_labels(case["ref"], case["pred"])
        expected = list(case.get("expected_labels", []))
        # Score by the SET of categories present: character-level alignment
        # fragments a marker/fraction block into several regions, so raw region
        # counts are noisy while the set of error kinds on the sheet is stable.
        results[case["name"]] = {
            "expected": expected,
            "predicted": predicted,
            "match": set(predicted) == set(expected),
        }
    return results


def accuracy(results: dict[str, dict]) -> float:
    if not results:
        return 0.0
    matched = sum(1 for r in results.values() if r["match"])
    return matched / len(results)


def confusion(results: dict[str, dict]) -> dict[str, dict[str, int]]:
    """Per-category TP/FP/FN aggregated across fixtures (presence/set based)."""
    stats = {cat: {"tp": 0, "fp": 0, "fn": 0} for cat in ALL_CATEGORIES}
    for r in results.values():
        pred = set(r["predicted"])
        exp = set(r["expected"])
        for cat in ALL_CATEGORIES:
            in_pred = cat in pred
            in_exp = cat in exp
            if in_pred and in_exp:
                stats[cat]["tp"] += 1
            elif in_pred and not in_exp:
                stats[cat]["fp"] += 1
            elif in_exp and not in_pred:
                stats[cat]["fn"] += 1
    return stats


def _prf(tp: int, fp: int, fn: int) -> tuple[float, float, float]:
    precision = tp / (tp + fp) if (tp + fp) else 1.0
    recall = tp / (tp + fn) if (tp + fn) else 1.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
    return precision, recall, f1


def main() -> int:
    results = evaluate_all()
    print(f"OCR error classifier — {len(results)} fixture(s)\n")
    for name, r in sorted(results.items()):
        status = "PASS" if r["match"] else "FAIL"
        print(f"[{status}] {name}: predicted={r['predicted']} expected={r['expected']}")

    print("\nPer-category (TP/FP/FN → P/R/F1):")
    stats = confusion(results)
    for cat in sorted(ALL_CATEGORIES):
        s = stats[cat]
        if s["tp"] == s["fp"] == s["fn"] == 0:
            continue
        p, r_, f1 = _prf(s["tp"], s["fp"], s["fn"])
        print(
            f"  {cat:18s} tp={s['tp']} fp={s['fp']} fn={s['fn']} "
            f"P={p:.2f} R={r_:.2f} F1={f1:.2f}"
        )

    acc = accuracy(results)
    print(f"\nFixture label accuracy: {acc:.2f}")
    return 0 if acc == 1.0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
