#!/usr/bin/env python3
"""One gpt-6.1-sol reading of the Class 10 board-topper sheet.

Uses the saved sol-5 prompt and the paper's question text. Deployment is set
in this process only. Each page is written as it finishes so a later page can
be retried without repeating earlier ones.

    PYTHONPATH=. python3 eval/ocr-gt/run_sol_class10.py
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.answer_sheet_preprocess import prepare_answer_sheet_files_for_ocr  # noqa: E402
from app.llm import settings  # noqa: E402
from app.ocr import _prefer_ocr_text, ocr_single_file, question_stems_for_ocr  # noqa: E402
from app.schemas import UploadFileMeta  # noqa: E402
from app.utils import dedupe_text  # noqa: E402

HERE = Path(__file__).resolve().parent
PROMPT = HERE / "best-sol-pack" / "PROMPT.txt"
SETUP = HERE / "papers" / "board-topper" / "setup.json"
PDF = Path(
    "/Users/prakharagarwal/OCR-accuracy-check/2 Board Topper Class 10/"
    "Class 10 Student Answer/Class 10 Student Answer.pdf"
)
OUT = HERE / "sol-class10"
DEPLOYMENT = "gpt-6.1-sol"


def fill_prompt(template: str) -> str:
    data = json.loads(SETUP.read_text(encoding="utf-8"))
    stems = question_stems_for_ocr(data.get("questions") or [])
    payload = json.dumps(stems, ensure_ascii=False) if stems else "(none)"
    return template.replace("{questions_json}", payload)


async def main() -> None:
    settings.math_ocr_deployment = DEPLOYMENT
    template = PROMPT.read_text(encoding="utf-8")
    prompt = fill_prompt(template)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "prompt.txt").write_text(prompt, encoding="utf-8")
    upload = UploadFileMeta(filename=PDF.name, content_type="application/pdf", data=PDF.read_bytes())
    pages = await prepare_answer_sheet_files_for_ocr([upload], max_files=40)
    print(f"deployment {settings.math_ocr_deployment} pages {len(pages)}", flush=True)
    gate = asyncio.Semaphore(3)
    confidences: list[float | None] = [None] * len(pages)

    async def one(index: int, page: UploadFileMeta) -> None:
        dest = OUT / f"page-{index + 1:02d}.md"
        meta_path = OUT / f"page-{index + 1:02d}.json"
        if dest.exists() and meta_path.exists():
            saved = json.loads(meta_path.read_text(encoding="utf-8"))
            confidences[index] = saved.get("confidence")
            print(f"  page {index + 1} kept", flush=True)
            return
        async with gate:
            result = await ocr_single_file(
                page,
                document_type="answer_sheet",
                prompt=prompt,
            )
            text = dedupe_text(_prefer_ocr_text(result.text or "", result.latex))
            body = f"File {index + 1}: {page.filename}\n{text}\n"
            dest.write_text(body, encoding="utf-8")
            meta_path.write_text(
                json.dumps(
                    {
                        "page": index + 1,
                        "filename": page.filename,
                        "confidence": result.confidence,
                        "deployment": DEPLOYMENT,
                    },
                    indent=2,
                )
                + "\n",
                encoding="utf-8",
            )
            confidences[index] = result.confidence
            print(f"  page {index + 1} conf {result.confidence}", flush=True)

    await asyncio.gather(*(one(i, page) for i, page in enumerate(pages)))
    parts = [(OUT / f"page-{i + 1:02d}.md").read_text(encoding="utf-8").rstrip() for i in range(len(pages))]
    (OUT / "Class10.md").write_text("\n\n".join(parts) + "\n", encoding="utf-8")
    (OUT / "meta.json").write_text(
        json.dumps(
            {"deployment": DEPLOYMENT, "pages": len(pages), "confidence": confidences},
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"wrote {OUT / 'Class10.md'}", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
