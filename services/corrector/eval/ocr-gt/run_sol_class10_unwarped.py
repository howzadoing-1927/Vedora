#!/usr/bin/env python3
"""Reread the clipped Class 10 pages from the unwarped raster.

    PYTHONPATH=. python3 eval/ocr-gt/run_sol_class10_unwarped.py
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import pypdfium2 as pdfium

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.llm import settings  # noqa: E402
from app.ocr import _prefer_ocr_text, ocr_single_file  # noqa: E402
from app.pdf_utils import _render_page_png, pdf_render_scale  # noqa: E402
from app.schemas import UploadFileMeta  # noqa: E402
from app.utils import dedupe_text  # noqa: E402

HERE = Path(__file__).resolve().parent
PROMPT = HERE / "sol-class10" / "prompt.txt"
PDF = Path(
    "/Users/prakharagarwal/OCR-accuracy-check/2 Board Topper Class 10/"
    "Class 10 Student Answer/Class 10 Student Answer.pdf"
)
OUT = HERE / "sol-class10" / "unwarped"
PAGES = (3, 5, 15, 19, 31)
DEPLOYMENT = "gpt-6.1-sol"


async def main() -> None:
    settings.math_ocr_deployment = DEPLOYMENT
    prompt = PROMPT.read_text(encoding="utf-8")
    OUT.mkdir(parents=True, exist_ok=True)
    doc = pdfium.PdfDocument(str(PDF))
    gate = asyncio.Semaphore(3)

    async def one(number: int) -> None:
        page = doc[number - 1]
        scale = pdf_render_scale(float(page.get_width()), float(page.get_height()), dpi=150)
        png, _, _ = _render_page_png(page, scale=scale)
        page.close()
        upload = UploadFileMeta(
            filename=f"Class 10 Student Answer-page-{number}-unwarped.png",
            content_type="image/png",
            data=png,
        )
        async with gate:
            result = await ocr_single_file(upload, document_type="answer_sheet", prompt=prompt)
            text = dedupe_text(_prefer_ocr_text(result.text or "", result.latex))
            (OUT / f"page-{number:02d}.md").write_text(text + "\n", encoding="utf-8")
            print(f"page {number} conf {result.confidence}", flush=True)

    await asyncio.gather(*(one(number) for number in PAGES))
    doc.close()


if __name__ == "__main__":
    asyncio.run(main())
