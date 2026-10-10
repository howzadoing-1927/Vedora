#!/usr/bin/env python3
"""Compare the ink-preserving crop with the previous warp-or-crop path.

No model calls. A page is unchanged when the PNG bytes match.

    PYTHONPATH=. python3 eval/ocr-gt/compare_preprocess_crop.py
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import app.image_preprocess as ip  # noqa: E402
from app.pdf_utils import iter_pdf_pages_as_png  # noqa: E402

HERE = Path(__file__).resolve().parent
OUT = HERE / "preprocess-crop-check"
SHEETS = (
    (
        "better",
        Path(
            "/Users/prakharagarwal/OCR-accuracy-check/1 Amit Sir Differentiation/"
            "DifferentialSolutionBetter/DifferentialSolutionBetter.pdf"
        ),
    ),
    (
        "worse",
        Path(
            "/Users/prakharagarwal/OCR-accuracy-check/1 Amit Sir Differentiation/"
            "DifferentialSolutionWorse/DifferentialSolutionWorse.pdf"
        ),
    ),
    (
        "class10",
        Path(
            "/Users/prakharagarwal/OCR-accuracy-check/2 Board Topper Class 10/"
            "Class 10 Student Answer/Class 10 Student Answer.pdf"
        ),
    ),
    (
        "student10",
        Path(
            "/Users/prakharagarwal/OCR-accuracy-check/3 OS CorrectorTest Class 6/"
            "Student10_CorrectorTest/Student10_CorrectorTest.pdf"
        ),
    ),
)

_OMITS = ip._quad_omits_writing
_EXPAND = ip._expand_box_to_writing


def _never_omits(*_args, **_kwargs) -> bool:
    return False


def _keep_box(box, *_args, **_kwargs):
    return box


def _run(data: bytes, *, old: bool) -> ip.PreprocessResult:
    if old:
        ip._quad_omits_writing = _never_omits
        ip._expand_box_to_writing = _keep_box
    else:
        ip._quad_omits_writing = _OMITS
        ip._expand_box_to_writing = _EXPAND
    try:
        return ip.preprocess_student_image(data)
    finally:
        ip._quad_omits_writing = _OMITS
        ip._expand_box_to_writing = _EXPAND


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    report: list[dict] = []
    for name, pdf in SHEETS:
        if not pdf.is_file():
            raise SystemExit(f"missing pdf: {pdf}")
        pages = list(iter_pdf_pages_as_png(pdf.read_bytes(), filename=pdf.name))
        print(f"{name} {len(pages)} pages", flush=True)
        for index, page in enumerate(pages, start=1):
            old = _run(page.data, old=True)
            new = _run(page.data, old=False)
            changed = old.png_bytes != new.png_bytes
            row = {
                "sheet": name,
                "page": index,
                "changed": changed,
                "oldMode": old.meta.get("cropMode"),
                "newMode": new.meta.get("cropMode"),
                "oldSize": [old.meta.get("width"), old.meta.get("height")],
                "newSize": [new.meta.get("width"), new.meta.get("height")],
                "oldSha": _sha(old.png_bytes),
                "newSha": _sha(new.png_bytes),
            }
            report.append(row)
            mark = "CHANGED" if changed else "same"
            print(
                f"  {index:02d} {mark} {row['oldMode']} -> {row['newMode']} "
                f"{row['oldSize']} -> {row['newSize']}",
                flush=True,
            )
            if changed:
                dest = OUT / name
                dest.mkdir(parents=True, exist_ok=True)
                (dest / f"page-{index:02d}-new.png").write_bytes(new.png_bytes)
    (OUT / "report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    changed = [row for row in report if row["changed"]]
    print(f"changed {len(changed)} / {len(report)}", flush=True)
    print(f"wrote {OUT / 'report.json'}", flush=True)


if __name__ == "__main__":
    main()
