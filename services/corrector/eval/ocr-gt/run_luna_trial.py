#!/usr/bin/env python3
"""One Luna trial on Student 10 and Differential Solution Better.

The prompt file is the only thing that changes between trials. Deployment is
gpt-6-luna for this process only. Live settings are not written.

    PYTHONPATH=. python3 eval/ocr-gt/run_luna_trial.py 1 path/to/prompt.txt
"""

from __future__ import annotations

import asyncio
import io
import json
import os
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.answer_sheet_preprocess import prepare_answer_sheet_files_for_ocr  # noqa: E402
from app.llm import settings  # noqa: E402
from app.ocr import _prefer_ocr_text, ocr_single_file, question_stems_for_ocr  # noqa: E402
from app.schemas import UploadFileMeta  # noqa: E402
from app.utils import dedupe_text  # noqa: E402

HERE = Path(__file__).resolve().parent
PACK = HERE / "best-sol-pack" / "PROMPT.txt"
OUT = HERE / "luna-trials"
DEPLOYMENT = "gpt-6-luna"

SHEETS = (
    {
        "name": "Student10",
        "pdf": Path("/Users/prakharagarwal/OCR-accuracy-check/3 OS CorrectorTest Class 6/Student10_CorrectorTest/Student10_CorrectorTest.pdf"),
        "setup": HERE / "papers" / "os-corrector-test" / "setup.json",
    },
    {
        "name": "DifferentialSolutionBetter",
        "pdf": Path("/Users/prakharagarwal/OCR-accuracy-check/1 Amit Sir Differentiation/DifferentialSolutionBetter/DifferentialSolutionBetter.pdf"),
        "setup": HERE / "papers" / "amit-sir" / "setup.json",
    },
)


def split_bands(page: UploadFileMeta, bands: int, overlap: int = 80) -> list[UploadFileMeta]:
    """Cut one page into horizontal bands. Overlap keeps a line on the cut."""
    if bands <= 1:
        return [page]
    image = Image.open(io.BytesIO(page.data))
    width, height = image.size
    step = height / bands
    pieces: list[UploadFileMeta] = []
    for index in range(bands):
        top = int(round(index * step))
        bottom = int(round((index + 1) * step))
        if index:
            top = max(0, top - overlap)
        if index < bands - 1:
            bottom = min(height, bottom + overlap)
        crop = image.crop((0, top, width, bottom))
        buffer = io.BytesIO()
        crop.save(buffer, format="PNG")
        pieces.append(
            UploadFileMeta(
                filename=f"{page.filename}-band-{index + 1}.png",
                content_type="image/png",
                data=buffer.getvalue(),
            )
        )
    return pieces


def fill_prompt(template: str, setup_path: Path) -> str:
    data = json.loads(setup_path.read_text(encoding="utf-8"))
    stems = question_stems_for_ocr(data.get("questions") or [])
    if "{question_numbers_only}" in template:
        numbers = [
            {"questionNumber": stem.get("questionNumber"), "questionLabel": stem.get("questionLabel")}
            for stem in stems
            if stem.get("questionNumber") or stem.get("questionLabel")
        ]
        payload = json.dumps(numbers, ensure_ascii=False) if numbers else "(none)"
        return template.replace("{question_numbers_only}", payload)
    payload = json.dumps(stems, ensure_ascii=False) if stems else "(none)"
    return template.replace("{questions_json}", payload)


async def run_sheet(template: str, sheet: dict) -> dict:
    prompt = fill_prompt(template, sheet["setup"])
    pdf = sheet["pdf"]
    upload = UploadFileMeta(filename=pdf.name, content_type="application/pdf", data=pdf.read_bytes())
    pages = await prepare_answer_sheet_files_for_ocr([upload], max_files=40)
    band_count = int(os.getenv("LUNA_BANDS", "1") or "1")
    if band_count > 1:
        pages = [piece for page in pages for piece in split_bands(page, band_count)]
    gate = asyncio.Semaphore(3)

    async def one(index: int, page: UploadFileMeta):
        async with gate:
            result = await ocr_single_file(
                page,
                document_type="answer_sheet",
                prompt=prompt,
                image_first=os.getenv("LUNA_IMAGE_FIRST", "").strip() in {"1", "true", "yes"},
            )
            text = dedupe_text(_prefer_ocr_text(result.text or "", result.latex))
            print(f"  {sheet['name']} page {index + 1} conf {result.confidence}", flush=True)
            return index, page.filename, text, result.confidence

    done = await asyncio.gather(*(one(i, page) for i, page in enumerate(pages)))
    done.sort()
    body = "\n\n".join(f"File {i + 1}: {name}\n{text}" for i, name, text, _ in done)
    return {
        "text": body,
        "confidence": [conf for _, _, _, conf in done],
        "pages": len(pages),
    }


async def main(trial: int, prompt_path: Path) -> None:
    settings.math_ocr_deployment = DEPLOYMENT
    if os.getenv("LUNA_REASONING", "").strip().lower() in {"off", "none", "0"}:
        os.environ["MATH_OCR_REASONING_EFFORT"] = "off"
    template = prompt_path.read_text(encoding="utf-8")
    dest = OUT / f"trial-{trial}"
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "prompt.txt").write_text(template, encoding="utf-8")
    print(f"trial {trial} deployment {settings.math_ocr_deployment}", flush=True)
    meta = {"deployment": DEPLOYMENT, "prompt": str(prompt_path), "sheets": {}}
    for sheet in SHEETS:
        print(f"sheet {sheet['name']}", flush=True)
        result = await run_sheet(template, sheet)
        (dest / f"{sheet['name']}.md").write_text(result["text"] + "\n", encoding="utf-8")
        meta["sheets"][sheet["name"]] = {
            "pages": result["pages"],
            "confidence": result["confidence"],
        }
    (dest / "meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {dest}", flush=True)


if __name__ == "__main__":
    trial = int(sys.argv[1])
    prompt = Path(sys.argv[2]) if len(sys.argv) > 2 else PACK
    asyncio.run(main(trial, prompt))
