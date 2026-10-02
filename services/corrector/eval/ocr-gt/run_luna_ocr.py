#!/usr/bin/env python3
"""Re-OCR the 28 scored sheets with the current MATH_OCR_DEPLOYMENT.

Writes under raw-ocr-luna/ and skips a sheet whose JSON has no error, so the
batch can be resumed. Does not touch the gpt-5.4-mini raw-ocr files.
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import traceback
from pathlib import Path

from dotenv import load_dotenv

REPO = Path(__file__).resolve().parents[4]
CORRECT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(CORRECT))
load_dotenv(REPO / ".env")
os.environ.pop("CORRECTOR_TRACE_DIR", None)

from app.llm import settings  # noqa: E402
from app.ocr import ocr_files, question_stems_for_ocr  # noqa: E402
from app.schemas import UploadFileMeta  # noqa: E402

PAIRS = Path(__file__).resolve().parent / "pairs"
OUT = Path(os.environ.get("LUNA_OUT") or Path(__file__).resolve().parent / "raw-ocr-luna")
SETUPS = {
    "amit-sir": Path(__file__).resolve().parent / "papers" / "amit-sir" / "setup.json",
    "board-topper": Path(__file__).resolve().parent / "papers" / "board-topper" / "setup.json",
    "os-corrector-test": Path(__file__).resolve().parent / "papers" / "os-corrector-test" / "setup.json",
}


def _stems(setup_path: Path) -> list[dict]:
    data = json.loads(setup_path.read_text(encoding="utf-8"))
    return question_stems_for_ocr(data.get("questions") or [])


def _write(paper: str, sheet: str, pdf_name: str, payload: dict) -> None:
    dest = OUT / paper
    dest.mkdir(parents=True, exist_ok=True)
    label = f"{sheet}+OCR"
    body = {"label": label, "paper": paper, "sourcePdf": pdf_name, "deployment": settings.math_ocr_deployment, **payload}
    (dest / f"{label}.json").write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    latex = payload.get("latex") or payload.get("text") or ""
    header = (
        f"# {label}\n\n"
        f"Source: `{pdf_name}`  \n"
        f"Paper: {paper}  \n"
        f"Pages: {payload.get('pageCount')}\n\n"
        "Correct the OCR below. Keep `[DIAGRAM]` and `[STRIKE]` markers.\n\n"
        "---\n\n"
    )
    (dest / f"{label}.md").write_text(header + latex + "\n", encoding="utf-8")


async def _one(paper: str, sheet: str, pdf: Path, stems: list[dict]) -> str:
    label = f"{sheet}+OCR"
    out_json = OUT / paper / f"{label}.json"
    if out_json.exists():
        existing = json.loads(out_json.read_text(encoding="utf-8"))
        if not existing.get("error") and existing.get("latex"):
            print(f"SKIP {label}", flush=True)
            return "skip"
    print(f"START {label} ({pdf.stat().st_size} bytes) model={settings.math_ocr_deployment}", flush=True)
    upload = UploadFileMeta(filename=pdf.name, content_type="application/pdf", data=pdf.read_bytes())
    results, aggregate = await ocr_files(
        [upload],
        document_type="answer_sheet",
        question_stems=stems,
        subject="math",
        language="en",
    )
    _write(
        paper,
        sheet,
        pdf.name,
        {
            "pageCount": len(results),
            "confidence": aggregate.confidence,
            "text": aggregate.text,
            "latex": aggregate.latex,
        },
    )
    print(f"DONE {label} pages={len(results)} confidence={aggregate.confidence}", flush=True)
    return "ok"


async def main() -> int:
    only = {part for part in os.environ.get("LUNA_ONLY", "").split(",") if part}
    manifest = json.loads((PAIRS / "manifest.json").read_text(encoding="utf-8"))
    stems = {paper: _stems(path) for paper, path in SETUPS.items()}
    jobs = []
    for row in manifest["pairs"]:
        if only and row["sheet"] not in only and f"{row['paper']}/{row['sheet']}" not in only:
            continue
        pdf = Path(row["pred"]).parent / row["pdf"]
        jobs.append((row["paper"], row["sheet"], pdf, stems[row["paper"]]))
    print(f"TOTAL sheets={len(jobs)} deployment={settings.math_ocr_deployment}", flush=True)
    failed: list[str] = []
    for attempt in (1, 2):
        pending = jobs if attempt == 1 else [job for job in jobs if job[1] in failed]
        if attempt == 2 and pending:
            print(f"RETRY {len(pending)}", flush=True)
        failed = []
        for paper, sheet, pdf, sheet_stems in pending:
            try:
                await _one(paper, sheet, pdf, sheet_stems)
            except Exception as exc:  # noqa: BLE001 — record and continue the batch
                print(f"FAIL {sheet}: {exc}", flush=True)
                traceback.print_exc()
                _write(paper, sheet, pdf.name, {"error": str(exc), "pageCount": None, "text": "", "latex": ""})
                failed.append(sheet)
    print(f"LUNA_OCR_DONE failed={len(failed)} {failed}", flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
