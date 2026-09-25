#!/usr/bin/env python3
"""Raw OCR of the student answer sheets for the three verified papers.

Each sheet is labeled ``<pdf stem>+OCR``. Outputs are written under
``raw-ocr/<paper>/`` as JSON plus a Markdown file for manual correction.
Already-written JSON files are skipped, so the batch can be resumed.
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

from app.ocr import ocr_files, question_stems_for_ocr  # noqa: E402
from app.schemas import UploadFileMeta  # noqa: E402

SHEETS = Path("/Users/prakharagarwal/Student Answer and Solutions")
OUT = Path(__file__).resolve().parent / "raw-ocr"
PAPERS = (
    {
        "id": "amit-sir",
        "setup": Path(__file__).resolve().parent / "papers" / "amit-sir" / "setup.json",
        "pdfs": sorted((SHEETS / "Amit Sir QP").glob("DifferentialSolution*.pdf")),
    },
    {
        "id": "board-topper",
        "setup": Path(__file__).resolve().parent / "papers" / "board-topper" / "setup.json",
        "pdfs": sorted((SHEETS / "Board Topper").glob("*Answer*.pdf")),
    },
    {
        "id": "os-corrector-test",
        "setup": Path(__file__).resolve().parent / "papers" / "os-corrector-test" / "setup.json",
        "pdfs": sorted((SHEETS / "OS_CorrectorTest").glob("Student*.pdf")),
    },
)


def _stems(setup_path: Path) -> list[dict]:
    data = json.loads(setup_path.read_text(encoding="utf-8"))
    return question_stems_for_ocr(data.get("questions") or [])


def _write(paper: str, pdf: Path, payload: dict) -> None:
    dest = OUT / paper
    dest.mkdir(parents=True, exist_ok=True)
    label = f"{pdf.stem}+OCR"
    body = {
        "label": label,
        "paper": paper,
        "sourcePdf": pdf.name,
        **payload,
    }
    (dest / f"{label}.json").write_text(
        json.dumps(body, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    latex = payload.get("latex") or payload.get("text") or ""
    pages = payload.get("pageCount")
    header = (
        f"# {label}\n\n"
        f"Source: `{pdf.name}`  \n"
        f"Paper: {paper}  \n"
        f"Pages: {pages}\n\n"
        "Correct the OCR below. Keep `[DIAGRAM]` and `[STRIKE]` markers.\n\n"
        "---\n\n"
    )
    (dest / f"{label}.md").write_text(header + latex + "\n", encoding="utf-8")


async def _one(paper: str, pdf: Path, stems: list[dict]) -> str:
    label = f"{pdf.stem}+OCR"
    out_json = OUT / paper / f"{label}.json"
    if out_json.exists():
        existing = json.loads(out_json.read_text(encoding="utf-8"))
        if not existing.get("error"):
            print(f"SKIP {label}", flush=True)
            return "skip"
    print(f"START {label} ({pdf.stat().st_size} bytes)", flush=True)
    upload = UploadFileMeta(
        filename=pdf.name,
        content_type="application/pdf",
        data=pdf.read_bytes(),
    )
    _results, aggregate = await ocr_files(
        [upload],
        document_type="answer_sheet",
        question_stems=stems,
        subject="math",
        language="en",
    )
    page_count = len(_results)
    _write(
        paper,
        pdf,
        {
            "pageCount": page_count,
            "confidence": aggregate.confidence,
            "text": aggregate.text,
            "latex": aggregate.latex,
        },
    )
    print(f"DONE {label} pages={page_count} confidence={aggregate.confidence}", flush=True)
    return "ok"


async def main() -> int:
    jobs: list[tuple[str, Path, list[dict]]] = []
    for paper in PAPERS:
        stems = _stems(paper["setup"])
        pdfs = list(paper["pdfs"])
        print(f"PAPER {paper['id']} stems={len(stems)} sheets={len(pdfs)}", flush=True)
        for pdf in pdfs:
            jobs.append((paper["id"], pdf, stems))
    print(f"TOTAL sheets={len(jobs)}", flush=True)
    failed: list[str] = []
    for attempt in (1, 2):
        pending = jobs if attempt == 1 else [
            job for job in jobs if f"{job[1].stem}+OCR" in failed
        ]
        if attempt == 2 and pending:
            print(f"RETRY {len(pending)}", flush=True)
        failed = []
        for paper, pdf, stems in pending:
            try:
                await _one(paper, pdf, stems)
            except Exception as exc:  # noqa: BLE001 — record and continue the batch
                label = f"{pdf.stem}+OCR"
                print(f"FAIL {label}: {exc}", flush=True)
                traceback.print_exc()
                _write(
                    paper,
                    pdf,
                    {"error": str(exc), "pageCount": None, "text": "", "latex": ""},
                )
                failed.append(label)
    print(f"RAW_OCR_DONE failed={len(failed)} {failed}", flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
