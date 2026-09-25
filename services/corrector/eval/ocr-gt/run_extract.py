#!/usr/bin/env python3
"""Extract questions from a question-paper PDF via the worksheet-upload
(layout-v2) pipeline, print them for verification, and save setup.json.

Usage:
  EXTRACT_PIPELINE=layout-v2 PYTHONPATH=services/corrector \
    python3 services/corrector/eval/ocr-gt/run_extract.py <question_paper.pdf> <out_setup.json> [subject] [language]
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

_CORRECT = Path(__file__).resolve().parents[2]  # services/corrector
_REPO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(_CORRECT))

# Load creds into the environment (the app only does this via main.py).
from dotenv import load_dotenv  # noqa: E402

load_dotenv(_REPO / ".env")

from app.schemas import UploadFileMeta  # noqa: E402
from app.question_setup_pipeline import run_extract_questions_stream  # noqa: E402


async def _extract(pdf: Path, subject: str, language: str) -> dict:
    upload = UploadFileMeta(
        filename=pdf.name, content_type="application/pdf", data=pdf.read_bytes()
    )
    lines: list[str] = []
    async for line in run_extract_questions_stream([upload], subject=subject, language=language):
        lines.append(line)
    for line in reversed(lines):
        try:
            ev = json.loads(line)
        except Exception:
            continue
        if ev.get("type") == "question_setup_result":
            return ev["data"]
        if ev.get("type") == "error":
            raise RuntimeError(ev.get("message"))
    raise RuntimeError("No question_setup_result emitted")


def main() -> int:
    pdf = Path(sys.argv[1])
    out = Path(sys.argv[2])
    subject = sys.argv[3] if len(sys.argv) > 3 else "math"
    language = sys.argv[4] if len(sys.argv) > 4 else "en"

    data = asyncio.run(_extract(pdf, subject, language))
    questions = data.get("questions") or []
    out.write_text(
        json.dumps(
            {"questions": questions, "marks": [], "subject": subject, "language": language},
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"\n=== {pdf.name}: {len(questions)} question(s) -> {out} ===")
    for q in questions:
        num = q.get("questionNumber")
        text = (q.get("question") or "").replace("\n", " ").strip()
        if len(text) > 240:
            text = text[:240] + "…"
        print(f"[{num}] {text}")
        passage = (q.get("passage") or "").strip()
        if passage:
            p = passage.replace("\n", " ")
            print(f"     passage: {p[:160]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
