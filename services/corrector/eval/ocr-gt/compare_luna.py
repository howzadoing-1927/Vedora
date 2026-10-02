#!/usr/bin/env python3
"""Score the Luna OCR against the frozen gpt-5.4-mini report and list new holes.

A hole is a sheet CER that rose, a question that was quiet and became loud,
a new diagram miss, higher digit or hallucination mass, or a new attribution miss.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from eval.ocr_pair_prep import prepare_side  # noqa: E402
from eval.ocr_pair_score import diagram_rollup, rollup, score_sheet  # noqa: E402

PAIRS = Path(__file__).resolve().parent / "pairs"
LUNA = Path(__file__).resolve().parent / "raw-ocr-luna"
QUIET = 0.05
LOUD = 0.20


def _mass(stats: dict, name: str) -> int:
    return int(stats.get("categoryMass", {}).get(name, 0))


def _miss_key(miss: dict) -> tuple:
    return (miss.get("q"), miss.get("side"), miss.get("reason"), miss.get("kind"))


def _diagram_key(row: dict) -> tuple:
    return (row["q"], row["index"])


def _diagram_bad(row: dict) -> bool:
    if row["presence"] != "matched":
        return True
    numbers = row["numbers"]
    letters = row["letters"]
    return bool(numbers["refOnly"] or numbers["predOnly"] or letters["refOnly"] or letters["predOnly"])


def score_luna() -> dict:
    manifest = json.loads((PAIRS / "manifest.json").read_text(encoding="utf-8"))
    sheets = []
    for row in manifest["pairs"]:
        ref = (PAIRS / row["paper"] / row["sheet"] / "ref.canonical.txt").read_text(encoding="utf-8")
        luna_md = LUNA / row["paper"] / f"{row['sheet']}+OCR.md"
        pred = prepare_side(luna_md.read_text(encoding="utf-8")).canonical
        print(f"score {row['paper']}/{row['sheet']}", flush=True)
        scored = score_sheet(ref, pred)
        sheets.append({"paper": row["paper"], "sheet": row["sheet"], **scored})
    return {
        "deployment": "gpt-6-luna",
        "pairCount": len(sheets),
        "overall": rollup(sheets),
        "diagrams": diagram_rollup(sheets),
        "sheets": sheets,
    }


def holes(baseline: dict, luna: dict) -> list[dict]:
    found: list[dict] = []
    base_sheets = { (s["paper"], s["sheet"]): s for s in baseline["sheets"] }
    for sheet in luna["sheets"]:
        key = (sheet["paper"], sheet["sheet"])
        before = base_sheets[key]
        if sheet["canonicalCer"] > before["canonicalCer"] + 1e-9:
            found.append(
                {
                    "kind": "sheet_cer",
                    "sheet": f"{key[0]}/{key[1]}",
                    "before": round(before["canonicalCer"], 4),
                    "after": round(sheet["canonicalCer"], 4),
                }
            )
        before_q = {q["q"]: q for q in before["questions"]}
        for question in sheet["questions"]:
            old = before_q.get(question["q"])
            if old is None:
                continue
            if old["canonicalCer"] < QUIET and question["canonicalCer"] >= LOUD and question["refChars"] >= 15:
                found.append(
                    {
                        "kind": "question_cer",
                        "sheet": f"{key[0]}/{key[1]}",
                        "q": question["q"],
                        "before": round(old["canonicalCer"], 4),
                        "after": round(question["canonicalCer"], 4),
                    }
                )
        before_misses = {_miss_key(miss) for miss in before["attributionMisses"]}
        for miss in sheet["attributionMisses"]:
            if _miss_key(miss) not in before_misses:
                found.append(
                    {
                        "kind": "attribution",
                        "sheet": f"{key[0]}/{key[1]}",
                        "q": miss.get("q"),
                        "side": miss.get("side"),
                        "reason": miss.get("reason"),
                    }
                )
        before_diagrams = {_diagram_key(row): row for row in before.get("diagrams") or []}
        for row in sheet["diagrams"]:
            old = before_diagrams.get(_diagram_key(row))
            if _diagram_bad(row) and (old is None or not _diagram_bad(old)):
                found.append(
                    {
                        "kind": "diagram",
                        "sheet": f"{key[0]}/{key[1]}",
                        "q": row["q"],
                        "presence": row["presence"],
                        "numbers": row["numbers"],
                        "letters": row["letters"],
                    }
                )
    for name in ("digit", "hallucination"):
        before_mass = _mass(baseline["overall"], name)
        after_mass = _mass(luna["overall"], name)
        if after_mass > before_mass:
            found.append({"kind": f"{name}_mass", "before": before_mass, "after": after_mass})
    return found


def main() -> int:
    baseline = json.loads((PAIRS / "report-gpt-5.4-mini.json").read_text(encoding="utf-8"))
    luna = score_luna()
    found = holes(baseline, luna)
    luna["holes"] = found
    luna["beatsBar"] = (
        luna["overall"]["macroCer"] < baseline["overall"]["macroCer"]
        and luna["overall"]["microCer"] < baseline["overall"]["microCer"]
        and not found
    )
    out = PAIRS / "report-gpt-6-luna.json"
    out.write_text(json.dumps(luna, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"\nwrote {out}")
    print(
        f"mini  macro {baseline['overall']['macroCer']:.4f}  micro {baseline['overall']['microCer']:.4f}"
    )
    print(
        f"luna  macro {luna['overall']['macroCer']:.4f}  micro {luna['overall']['microCer']:.4f}  "
        f"holes {len(found)}  beatsBar {luna['beatsBar']}"
    )
    for hole in found[:40]:
        print(f"  {hole}")
    if len(found) > 40:
        print(f"  ... {len(found) - 40} more")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
