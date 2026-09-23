#!/usr/bin/env python3
"""Score a single (ground-truth LaTeX, OCR output) pair into a CER + error report.

This is the loop closer: once the pipeline produces OCR for an answer sheet
(e.g. ``01-ocr.txt`` from ``scripts/inspect_one_student.py``) and a human/model
provides the corrected true LaTeX, this turns the pair into a canonical CER and
an automatic error-taxonomy breakdown (category mass + per-region labels).

Ground-truth rules (why the ``ref`` must be faithful):
  * transcribe the ink verbatim — never correct the student's math, keep wrong
    answers and struck-out work. A "corrected" ground truth silently hides the
    exact errors the marker must catch and biases the eval.

Usage::

    cd services/corrector
    PYTHONPATH=. python eval/ocr_errors/report.py --ref true.tex --pred 01-ocr.txt
    # append the pair to a real (diagnostic) corpus:
    PYTHONPATH=. python eval/ocr_errors/report.py --ref true.tex --pred 01-ocr.txt \
        --name sheet1_q3 --append eval/ocr_errors/real_fixtures.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from eval.metrics import canonicalize, character_error_rate, levenshtein  # noqa: E402
from eval.ocr_error_classify import category_counts, classify  # noqa: E402


def score_pair(ref: str, pred: str) -> dict:
    """Return CER + error-taxonomy diagnostics for one ref/pred pair."""
    labeled = classify(ref, pred)
    return {
        "raw_cer": character_error_rate(ref, pred, canonical=False),
        "canonical_cer": character_error_rate(ref, pred, canonical=True),
        "edit_distance": levenshtein(canonicalize(ref), canonicalize(pred)),
        "ref_chars": len(canonicalize(ref)),
        "category_mass": category_counts(ref, pred),
        "categories": sorted({le.category for le in labeled}),
        "regions": [
            {
                "category": le.category,
                "ref_text": le.region.ref_text,
                "pred_text": le.region.pred_text,
                "size": le.region.size,
            }
            for le in labeled
        ],
    }


def _format(name: str, result: dict) -> str:
    lines = [
        f"# {name}",
        f"  raw CER:       {result['raw_cer']:.4f}",
        f"  canonical CER: {result['canonical_cer']:.4f}  "
        f"({result['edit_distance']} edits / {result['ref_chars']} chars)",
        f"  categories:    {', '.join(result['categories']) or '(none)'}",
        "  category mass:",
    ]
    for cat, mass in sorted(result["category_mass"].items(), key=lambda kv: -kv[1]):
        lines.append(f"    {cat:18s} {mass}")
    if result["regions"]:
        lines.append("  regions:")
        for r in result["regions"]:
            lines.append(
                f"    [{r['category']}] ref={r['ref_text']!r} pred={r['pred_text']!r} (size {r['size']})"
            )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ref", required=True, help="Ground-truth LaTeX file (faithful transcription).")
    parser.add_argument("--pred", required=True, help="OCR output file (e.g. 01-ocr.txt).")
    parser.add_argument("--name", default="pair", help="Label for this pair.")
    parser.add_argument("--json", action="store_true", help="Emit JSON instead of a text report.")
    parser.add_argument("--append", default=None, help="Append {name, ref, pred} to this corpus JSON.")
    args = parser.parse_args(argv)

    ref = Path(args.ref).read_text(encoding="utf-8")
    pred = Path(args.pred).read_text(encoding="utf-8")
    result = score_pair(ref, pred)

    if args.json:
        print(json.dumps({"name": args.name, **result}, ensure_ascii=False, indent=2))
    else:
        print(_format(args.name, result))

    if args.append:
        path = Path(args.append)
        corpus = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
        corpus = [c for c in corpus if c.get("name") != args.name]
        corpus.append({"name": args.name, "ref": ref, "pred": pred})
        path.write_text(json.dumps(corpus, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"\nappended '{args.name}' -> {path} ({len(corpus)} pair(s))")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
