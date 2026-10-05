#!/usr/bin/env python3
"""One GPT 6.1 Sol trial on the six fixed sheets.

Usage: TRIAL=t1|t2|t3|t4|t5|t6|t7 python eval/ocr-gt/run_sol_trial.py
"""

from __future__ import annotations

import asyncio
import io
import json
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

REPO = Path(__file__).resolve().parents[4]
CORRECT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(CORRECT))
load_dotenv(REPO / ".env")
os.environ["MATH_OCR_DEPLOYMENT"] = "gpt-6.1-sol"
os.environ.pop("CORRECTOR_TRACE_DIR", None)
_TRIAL = os.environ.get("TRIAL", "").strip()
if _TRIAL == "t3":
    os.environ["MATH_OCR_REASONING_EFFORT"] = "off"
elif _TRIAL == "t4":
    os.environ["MATH_OCR_REASONING_EFFORT"] = "high"
elif _TRIAL == "t6":
    os.environ["ANSWER_SHEET_PDF_DPI"] = "300"
    os.environ["ANSWER_SHEET_MAX_LONG_EDGE"] = "4096"

from app.answer_sheet_preprocess import prepare_answer_sheet_files_for_ocr  # noqa: E402
from app.ocr import ocr_files, ocr_single_file, question_stems_for_ocr  # noqa: E402
from app.schemas import UploadFileMeta  # noqa: E402

GT = Path(__file__).resolve().parent
PAIRS = GT / "pairs"
BASE_PROMPT = (GT / "best-sol-pack" / "PROMPT.txt").read_text(encoding="utf-8")
TRIALS = GT / "sol-trial-prompts"
OUT_ROOT = GT
SHEETS = (
    ("amit-sir", "DifferentialSolutionBetter"),
    ("amit-sir", "DifferentialSolutionWorse"),
    ("board-topper", "Class 10 Student Answer"),
    ("os-corrector-test", "Student4_CorrectorTest"),
    ("os-corrector-test", "Student10_CorrectorTest"),
    ("os-corrector-test", "Student26_CorrectorTest"),
)
SETUPS = {
    "amit-sir": GT / "papers" / "amit-sir" / "setup.json",
    "board-topper": GT / "papers" / "board-topper" / "setup.json",
    "os-corrector-test": GT / "papers" / "os-corrector-test" / "setup.json",
}

VERBATIM = """You transcribe a handwritten mathematics answer sheet.

Return only JSON with keys text, latex, and confidence.
Put the same plain-text transcription in both text and latex.
Do not use LaTeX commands. Do not use \\( or \\[.
Do not solve, complete, or correct anything.
Keep mistakes, incomplete lines, copied questions, and crossed-out words.
Write a crossed-out word as [STRIKE]word[ENDSTRIKE] with the markers inside the line, not inside any math delimiter.
Use [unclear] only for one unreadable character.
One line of the page is one line of the transcription.
confidence is 0 to 1 for how sure you are of the ink.
"""

TAG_PASS = """You are given an image and a verbatim transcription in the user text below the image notes.

Add only [TEXT q=N] ... [/TEXT] wrappers and [STRIKE] ... [ENDSTRIKE] around ink that is crossed out.
Do not change, add, or delete any other character from the verbatim transcription.
Use q=? when the question number is not clear.
Return JSON with text and latex set to that tagged transcription, and confidence from 0 to 1.

Verbatim transcription:
"""


def _stems(paper: str) -> list[dict]:
    data = json.loads(SETUPS[paper].read_text(encoding="utf-8"))
    return question_stems_for_ocr(data.get("questions") or [])


def _jobs() -> list[tuple[str, str, Path, list[dict]]]:
    manifest = json.loads((PAIRS / "manifest.json").read_text(encoding="utf-8"))
    by_sheet = {row["sheet"]: row for row in manifest["pairs"]}
    jobs = []
    for paper, sheet in SHEETS:
        row = by_sheet[sheet]
        pdf = Path(row["pred"]).parent / row["pdf"]
        stems = [] if os.environ.get("OCR_OMIT_STEMS") == "1" else _stems(paper)
        jobs.append((paper, sheet, pdf, stems))
    return jobs


def _write(dest: Path, paper: str, sheet: str, pdf_name: str, payload: dict) -> None:
    folder = dest / paper
    folder.mkdir(parents=True, exist_ok=True)
    label = f"{sheet}+OCR"
    body = {"label": label, "paper": paper, "sourcePdf": pdf_name, **payload}
    (folder / f"{label}.json").write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    latex = payload.get("latex") or payload.get("text") or ""
    header = (
        f"# {label}\n\nSource: `{pdf_name}`  \nPaper: {paper}  \n"
        f"Pages: {payload.get('pageCount')}\n\n---\n\n"
    )
    (folder / f"{label}.md").write_text(header + latex + "\n", encoding="utf-8")


def _done(dest: Path, paper: str, sheet: str) -> bool:
    path = dest / paper / f"{sheet}+OCR.json"
    if not path.exists():
        return False
    data = json.loads(path.read_text(encoding="utf-8"))
    return not data.get("error") and bool(data.get("latex") or data.get("text"))


def _bottom_third(page: UploadFileMeta) -> UploadFileMeta:
    from PIL import Image

    image = Image.open(io.BytesIO(page.data))
    width, height = image.size
    crop = image.crop((0, int(height * 2 / 3), width, height))
    buf = io.BytesIO()
    crop.save(buf, format="PNG")
    return UploadFileMeta(filename=f"bottom-{page.filename}", content_type="image/png", data=buf.getvalue())


async def _standard(dest: Path) -> None:
    for paper, sheet, pdf, stems in _jobs():
        if _done(dest, paper, sheet):
            print(f"SKIP {sheet}", flush=True)
            continue
        print(f"START {sheet}", flush=True)
        upload = UploadFileMeta(filename=pdf.name, content_type="application/pdf", data=pdf.read_bytes())
        results, aggregate = await ocr_files(
            [upload],
            document_type="answer_sheet",
            question_stems=stems,
            subject="math",
            language="en",
        )
        _write(dest, paper, sheet, pdf.name, {
            "pageCount": len(results),
            "confidence": aggregate.confidence,
            "text": aggregate.text,
            "latex": aggregate.latex,
        })
        print(f"DONE {sheet} pages={len(results)}", flush=True)


async def _per_page(dest: Path, mode: str) -> None:
    for paper, sheet, pdf, stems in _jobs():
        if _done(dest, paper, sheet):
            print(f"SKIP {sheet}", flush=True)
            continue
        print(f"START {sheet} {mode}", flush=True)
        upload = UploadFileMeta(filename=pdf.name, content_type="application/pdf", data=pdf.read_bytes())
        pages = await prepare_answer_sheet_files_for_ocr([upload], max_files=40)
        parts: list[str] = []
        for index, page in enumerate(pages, start=1):
            if mode == "two-pass":
                os.environ["SOL_PROMPT_PATH"] = str(TRIALS / "verbatim.txt")
                first = await ocr_single_file(page, document_type="answer_sheet", question_stems=stems, subject="math", language="en")
                verbatim = (first.latex or first.text or "").strip()
                os.environ["SOL_PROMPT_PATH"] = str(TRIALS / "tag-pass.txt")
                second = await ocr_single_file(
                    page,
                    document_type="answer_sheet",
                    question_stems=stems,
                    subject="math",
                    language="en",
                    prompt_suffix=verbatim,
                )
                parts.append((second.latex or second.text or verbatim).strip())
            else:
                extra = _bottom_third(page)
                result = await ocr_single_file(
                    page,
                    document_type="answer_sheet",
                    question_stems=stems,
                    subject="math",
                    language="en",
                    extra_files=[extra],
                    prompt_suffix="The second image is the bottom third of the same page. Use it only to read ink near the bottom edge. Do not transcribe it as a second page.",
                )
                parts.append((result.latex or result.text or "").strip())
            print(f"  page {index}/{len(pages)} {sheet}", flush=True)
        text = "\n\n".join(part for part in parts if part)
        _write(dest, paper, sheet, pdf.name, {"pageCount": len(pages), "confidence": None, "text": text, "latex": text})
        print(f"DONE {sheet} pages={len(pages)}", flush=True)


def _write_prompts() -> None:
    TRIALS.mkdir(parents=True, exist_ok=True)
    (TRIALS / "verbatim.txt").write_text(VERBATIM, encoding="utf-8")
    (TRIALS / "tag-pass.txt").write_text(TAG_PASS, encoding="utf-8")
    no_stems = BASE_PROMPT.replace("{questions_json}", "(none)")
    no_stems = no_stems.replace(
        "The known stems below are only for choosing N. Do not copy a stem into the answer.",
        "No question list is provided. Choose N only from the page.",
    )
    (TRIALS / "no-stems.txt").write_text(no_stems, encoding="utf-8")
    (TRIALS / "base.txt").write_text(BASE_PROMPT, encoding="utf-8")


async def main() -> int:
    trial = os.environ.get("TRIAL", "").strip()
    _write_prompts()
    dest = OUT_ROOT / {
        "t1": "raw-ocr-sol-t1",
        "t2": "raw-ocr-sol-t2",
        "t3": "raw-ocr-sol-t3",
        "t4": "raw-ocr-sol-t4",
        "t5": "raw-ocr-sol-t5",
        "t6": "raw-ocr-sol-t6",
        "t7": "raw-ocr-sol-t7",
    }[trial]
    if trial == "t1":
        os.environ["SOL_PROMPT_PATH"] = str(TRIALS / "verbatim.txt")
        await _standard(dest)
    elif trial == "t5":
        os.environ["SOL_PROMPT_PATH"] = str(TRIALS / "no-stems.txt")
        os.environ["OCR_OMIT_STEMS"] = "1"
        await _standard(dest)
    elif trial in {"t3", "t4", "t6"}:
        os.environ["SOL_PROMPT_PATH"] = str(TRIALS / "base.txt")
        await _standard(dest)
    elif trial == "t2":
        await _per_page(dest, "two-pass")
    elif trial == "t7":
        os.environ["SOL_PROMPT_PATH"] = str(TRIALS / "base.txt")
        await _per_page(dest, "bottom")
    else:
        raise SystemExit(f"unknown TRIAL {trial}")
    print(f"TRIAL_DONE {trial}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
