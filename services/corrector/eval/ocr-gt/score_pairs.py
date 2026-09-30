#!/usr/bin/env python3
"""Score the normalized OCR pairs and write pairs/report.json.

Reads ``ref.canonical.txt`` and ``pred.canonical.txt`` for each manifest row.
Prints macro/micro CER and the worst sheets. Does not call the marker.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from eval.ocr_pair_score import diagram_rollup, largest_regions, rollup, score_sheet  # noqa: E402

DEFAULT_PAIRS = Path(__file__).resolve().parent / "pairs"
_WORST = 8
_SNIPPET = 80


def _snippet(text: str) -> str:
    compact = " ".join((text or "").split())
    if len(compact) <= _SNIPPET:
        return compact
    return compact[: _SNIPPET - 1] + "…"


def _load_sheet(pairs_dir: Path, row: dict) -> dict:
    folder = pairs_dir / row["paper"] / row["sheet"]
    ref = (folder / "ref.canonical.txt").read_text(encoding="utf-8")
    pred = (folder / "pred.canonical.txt").read_text(encoding="utf-8")
    scored = score_sheet(ref, pred)
    return {
        "paper": row["paper"],
        "sheet": row["sheet"],
        **scored,
    }


def _print_rollup(label: str, stats: dict) -> None:
    mass = ", ".join(
        f"{name} {size}"
        for name, size in sorted(stats["categoryMass"].items(), key=lambda item: -item[1])
    )
    print(
        f"{label:<22} macro {stats['macroCer']:.4f}  micro {stats['microCer']:.4f}  "
        f"({stats['editDistance']} edits / {stats['refChars']} chars, {stats['sheets']} sheets)"
    )
    if mass:
        print(f"{'':22} mass: {mass}")


def _print_diagrams(label: str, stats: dict) -> None:
    print(
        f"{label:<22} diagrams matched {stats['matched']}  "
        f"missing {stats['missing']}  "
        f"inventory disagreements {stats['inventoryDisagreements']}"
    )


def _print_summary(report: dict) -> None:
    _print_rollup("overall", report["overall"])
    for paper, stats in report["papers"].items():
        _print_rollup(paper, stats)
    per_page = [
        f"{sheet['paper']}/{sheet['sheet']}"
        for sheet in report["sheets"]
        if sheet["alignment"] == "per-page"
    ]
    if per_page:
        print(
            "per-page regions: "
            + ", ".join(per_page)
            + " (sheet CER is still the full-string distance)"
        )
    _print_diagrams("diagrams", report["diagrams"])
    for paper, stats in report["papers"].items():
        _print_diagrams(paper, stats["diagrams"])
    print("\nworst sheets:")
    worst = sorted(report["sheets"], key=lambda sheet: -sheet["canonicalCer"])[:_WORST]
    for sheet in worst:
        print(
            f"  {sheet['paper']}/{sheet['sheet']}  "
            f"CER {sheet['canonicalCer']:.4f}  "
            f"({sheet['editDistance']} / {sheet['refChars']})"
        )
        for region in largest_regions(sheet):
            page = f" p{region['page']}" if "page" in region else ""
            print(
                f"    [{region['category']}]{page} "
                f"ref={_snippet(region['ref_text'])!r} "
                f"pred={_snippet(region['pred_text'])!r} "
                f"(size {region['size']})"
            )


def score_pairs(pairs_dir: Path) -> dict:
    manifest = json.loads((pairs_dir / "manifest.json").read_text(encoding="utf-8"))
    sheets = []
    for row in manifest["pairs"]:
        print(f"score {row['paper']}/{row['sheet']}", flush=True)
        sheets.append(_load_sheet(pairs_dir, row))

    by_paper: dict[str, list[dict]] = defaultdict(list)
    for sheet in sheets:
        by_paper[sheet["paper"]].append(sheet)

    papers = {}
    for paper, group in by_paper.items():
        papers[paper] = {**rollup(group), "diagrams": diagram_rollup(group)}
    return {
        "pairCount": len(sheets),
        "overall": rollup(sheets),
        "diagrams": diagram_rollup(sheets),
        "papers": papers,
        "sheets": sheets,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pairs", type=Path, default=DEFAULT_PAIRS)
    args = parser.parse_args(argv)
    report = score_pairs(args.pairs)
    out = args.pairs / "report.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"\nwrote {out}")
    _print_summary(report)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
