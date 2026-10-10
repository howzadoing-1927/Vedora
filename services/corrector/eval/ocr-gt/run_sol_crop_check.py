#!/usr/bin/env python3
"""Sol readings of pages whose ink-preserving crop changed the image.

Writes beside the saved readings. Already-finished pages are kept.

    PYTHONPATH=. python3 eval/ocr-gt/run_sol_crop_check.py
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.llm import settings  # noqa: E402
from app.ocr import _prefer_ocr_text, ocr_single_file  # noqa: E402
from app.schemas import UploadFileMeta  # noqa: E402
from app.utils import dedupe_text  # noqa: E402

HERE = Path(__file__).resolve().parent
CHECK = HERE / "preprocess-crop-check"
REPORT = CHECK / "report.json"
OUT = CHECK / "sol"
DEPLOYMENT = "gpt-6.1-sol"
PROMPTS = {
    "better": HERE / "best-sol-pack" / "DifferentialSolutionWorse" / "prompt.txt",
    "worse": HERE / "best-sol-pack" / "DifferentialSolutionWorse" / "prompt.txt",
    "class10": HERE / "sol-class10" / "prompt.txt",
    "student10": HERE / "best-sol-pack" / "Student10_CorrectorTest" / "prompt.txt",
}


async def main() -> None:
    settings.math_ocr_deployment = DEPLOYMENT
    rows = [row for row in json.loads(REPORT.read_text(encoding="utf-8")) if row["changed"]]
    prompts = {name: path.read_text(encoding="utf-8") for name, path in PROMPTS.items()}
    OUT.mkdir(parents=True, exist_ok=True)
    print(f"deployment {settings.math_ocr_deployment} pages {len(rows)}", flush=True)
    gate = asyncio.Semaphore(3)

    async def one(row: dict) -> None:
        sheet = row["sheet"]
        page = int(row["page"])
        dest_dir = OUT / sheet
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / f"page-{page:02d}.md"
        meta_path = dest_dir / f"page-{page:02d}.json"
        if dest.exists() and meta_path.exists():
            print(f"  {sheet} {page} kept", flush=True)
            return
        image = CHECK / sheet / f"page-{page:02d}-new.png"
        upload = UploadFileMeta(
            filename=f"{sheet}-page-{page}-crop-check.png",
            content_type="image/png",
            data=image.read_bytes(),
        )
        async with gate:
            result = await ocr_single_file(
                upload,
                document_type="answer_sheet",
                prompt=prompts[sheet],
            )
            text = dedupe_text(_prefer_ocr_text(result.text or "", result.latex))
            dest.write_text(text if text.endswith("\n") else text + "\n", encoding="utf-8")
            meta_path.write_text(
                json.dumps(
                    {
                        "sheet": sheet,
                        "page": page,
                        "confidence": result.confidence,
                        "deployment": DEPLOYMENT,
                        "oldMode": row["oldMode"],
                        "newMode": row["newMode"],
                    },
                    indent=2,
                )
                + "\n",
                encoding="utf-8",
            )
            print(f"  {sheet} {page} conf {result.confidence}", flush=True)

    await asyncio.gather(*(one(row) for row in rows))
    print(f"wrote {OUT}", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
