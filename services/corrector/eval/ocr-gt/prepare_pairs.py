#!/usr/bin/env python3
"""Build readable and canonical ref/pred copies from the human-checked pack.

Originals under the accuracy-check folder are read only. Derived files land
under ``eval/ocr-gt/pairs/``:

    pairs/manifest.json
    pairs/<paper>/<sheet>/ref.readable.md
    pairs/<paper>/<sheet>/pred.readable.md
    pairs/<paper>/<sheet>/ref.canonical.txt
    pairs/<paper>/<sheet>/pred.canonical.txt

Canonical text is what the next CER step should score. Readable text keeps
the human LaTeX after the preamble strip and the strike-closer alias.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from eval.metrics import canonicalize  # noqa: E402
from eval.ocr_pair_prep import (  # noqa: E402
    discover_pairs,
    prepare_side,
    readable_problems,
    strike_opener_count,
    strip_preamble,
)

DEFAULT_SRC = Path("/Users/prakharagarwal/OCR-accuracy-check")
DEFAULT_OUT = Path(__file__).resolve().parent / "pairs"

_STUDENT10 = ("os-corrector-test", "Student10_CorrectorTest")


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text if text.endswith("\n") else text + "\n", encoding="utf-8")


def _check_student10(out: Path) -> list[str]:
    ref = (out / "os-corrector-test" / "Student10_CorrectorTest" / "ref.readable.md").read_text(
        encoding="utf-8"
    )
    problems: list[str] = []
    if "Ans 1) B 242" not in ref:
        problems.append("Student 10 ref lost 'Ans 1) B 242'")
    if "82-91" not in ref:
        problems.append("Student 10 ref lost '82-91'")
    if "[STRIKE]5+4=9[ENDSTRIKE]" not in ref:
        problems.append("Student 10 strike span was not aliased to [ENDSTRIKE]")
    if "[/ENDSTRIKE]" in ref or "[UNSTRIKE]" in ref or "[/STRIKE]" in ref:
        problems.append("Student 10 ref still has a nonstandard closer")
    return problems


def prepare(src: Path, out: Path) -> int:
    pairs, problems = discover_pairs(src)
    if out.exists():
        for child in out.iterdir():
            if child.name == ".gitkeep":
                continue
            if child.is_dir():
                for path in sorted(child.rglob("*"), reverse=True):
                    if path.is_file():
                        path.unlink()
                for path in sorted(child.rglob("*"), reverse=True):
                    if path.is_dir():
                        path.rmdir()
                child.rmdir()
            elif child.is_file() and child.name != ".gitkeep":
                child.unlink()

    manifest: list[dict] = []
    for pair in pairs:
        pred_raw = pair.pred.read_text(encoding="utf-8")
        ref_raw = pair.ref.read_text(encoding="utf-8")
        # Count openers after the preamble strip. The header itself mentions `[STRIKE]`.
        pred_openers = strike_opener_count(strip_preamble(pred_raw)[0])
        ref_openers = strike_opener_count(strip_preamble(ref_raw)[0])
        pred = prepare_side(pred_raw)
        ref = prepare_side(ref_raw)
        dest = out / pair.paper / pair.sheet
        _write(dest / "pred.readable.md", pred.readable)
        _write(dest / "ref.readable.md", ref.readable)
        _write(dest / "pred.canonical.txt", pred.canonical)
        _write(dest / "ref.canonical.txt", ref.canonical)

        for side_name, side, raw_openers in (
            ("pred", pred, pred_openers),
            ("ref", ref, ref_openers),
        ):
            if side.strike_openers != raw_openers:
                problems.append(
                    f"{pair.paper}/{pair.sheet} {side_name}: "
                    f"[STRIKE] count {raw_openers} -> {side.strike_openers}"
                )
            if canonicalize(side.canonical) != side.canonical:
                problems.append(f"{pair.paper}/{pair.sheet} {side_name}: canonicalize is not idempotent")
            for issue in readable_problems(side.readable, require_file_banner=True):
                problems.append(f"{pair.paper}/{pair.sheet} {side_name}: {issue}")
            if not side.preamble_stripped:
                problems.append(f"{pair.paper}/{pair.sheet} {side_name}: no preamble marker")

        manifest.append(
            {
                "paper": pair.paper,
                "sheet": pair.sheet,
                "pdf": pair.pdf.name if pair.pdf else None,
                "pred": str(pair.pred),
                "ref": str(pair.ref),
                "predName": pair.pred.name,
                "refName": pair.ref.name,
                "closersAliased": {"pred": pred.closers_aliased, "ref": ref.closers_aliased},
                "strikeOpeners": {"pred": pred.strike_openers, "ref": ref.strike_openers},
            }
        )

    problems.extend(_check_student10(out))
    payload = {
        "source": str(src),
        "pairCount": len(manifest),
        "problems": problems,
        "pairs": manifest,
    }
    _write(out / "manifest.json", json.dumps(payload, ensure_ascii=False, indent=2))

    print(f"pairs: {len(manifest)}")
    print(f"problems: {len(problems)}")
    for problem in problems:
        print(f"  - {problem}")
    by_paper: dict[str, int] = {}
    for row in manifest:
        by_paper[row["paper"]] = by_paper.get(row["paper"], 0) + 1
    for paper, count in by_paper.items():
        print(f"  {paper}: {count}")
    return 1 if problems else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--src", type=Path, default=DEFAULT_SRC)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args(argv)
    return prepare(args.src, args.out)


if __name__ == "__main__":
    raise SystemExit(main())
