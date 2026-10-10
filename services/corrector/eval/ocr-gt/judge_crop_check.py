#!/usr/bin/env python3
"""Compare new Sol readings of changed crop pages with the previous readings."""

from __future__ import annotations

import json
import re
from difflib import SequenceMatcher
from pathlib import Path

HERE = Path(__file__).resolve().parent
CHECK = HERE / "preprocess-crop-check"
NEW = CHECK / "sol"

OLD = {
    "better": HERE / "sol-better" / "DifferentialSolutionBetter+OCR.md",
    "worse": HERE / "best-sol-pack" / "DifferentialSolutionWorse" / "output.md",
    "student10": HERE / "best-sol-pack" / "Student10_CorrectorTest" / "output.md",
}


def split_files(text: str) -> dict[int, str]:
    parts = re.split(r"(?=^File \d+:)", text, flags=re.M)
    out: dict[int, str] = {}
    for part in parts:
        match = re.match(r"File (\d+):", part)
        if match:
            out[int(match.group(1))] = part
    return out


def old_page(sheet: str, page: int) -> str:
    if sheet == "class10":
        return (HERE / "sol-class10" / f"page-{page:02d}.md").read_text(encoding="utf-8")
    return split_files(OLD[sheet].read_text(encoding="utf-8")).get(page, "")


def norm_line(line: str) -> str:
    line = re.sub(r"\[/?(?:TEXT|DIAGRAM)[^\]]*\]", " ", line)
    line = re.sub(r"\[(?:END)?STRIKE\]", " ", line)
    line = re.sub(r"\[(?:tick|unclear)[^\]]*\]", " ", line)
    line = line.replace("\\", "").replace("{", "").replace("}", "")
    line = line.replace("$", "").replace("✓", " ")
    line = re.sub(r"\s+", " ", line).strip().lower()
    return line


def content_lines(text: str) -> list[str]:
    lines = []
    for raw in text.splitlines():
        line = norm_line(raw)
        if len(line) < 12:
            continue
        if line.startswith("file "):
            continue
        lines.append(line)
    return lines


def missing(old_lines: list[str], new_lines: list[str]) -> list[str]:
    blob = "\n".join(new_lines)
    gone = []
    for line in old_lines:
        if line in blob:
            continue
        best = max((SequenceMatcher(None, line, other).ratio() for other in new_lines), default=0)
        if best < 0.72:
            gone.append(line)
    return gone


def main() -> None:
    rows = [row for row in json.loads((CHECK / "report.json").read_text()) if row["changed"]]
    report = []
    for row in rows:
        sheet, page = row["sheet"], int(row["page"])
        old = old_page(sheet, page)
        new = (NEW / sheet / f"page-{page:02d}.md").read_text(encoding="utf-8")
        gone = missing(content_lines(old), content_lines(new))
        gained = missing(content_lines(new), content_lines(old))
        report.append(
            {
                "sheet": sheet,
                "page": page,
                "oldMode": row["oldMode"],
                "newMode": row["newMode"],
                "missing": gone,
                "gained": gained[:8],
            }
        )
        print(f"{sheet} {page:02d} missing {len(gone)} gained {len(gained)}", flush=True)
        for line in gone[:6]:
            print(f"  - {line[:180]}", flush=True)
    (CHECK / "judgment.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
