#!/usr/bin/env python3
"""One Student 10 page on gpt-6.1-sol, with an eval-only prompt.

The default answer-sheet prompt is unchanged. This script passes the trial
text as the prompt argument and sets the deployment on the settings object
for this process only.

Usage, from services/corrector:
    PYTHONPATH=. python eval/ocr-gt/run_sol_student10.py 1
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
from app.ocr import ocr_single_file  # noqa: E402
from app.schemas import UploadFileMeta  # noqa: E402

PACK = Path(__file__).resolve().parent / "best-sol-pack" / "Student10_CorrectorTest"
BASE_PROMPT = PACK / "prompt.txt"
PAGE = PACK / "pages" / "page-01-Student10_CorrectorTest-page-1-preprocessed.png"
OUT_ROOT = Path(__file__).resolve().parent / "sol-student10"

DEPLOYMENT = "gpt-6.1-sol"

# General rules. They do not name a sheet, a question number, or a digit string.
STRIKE_EXTENT = (
    "A strike wraps only ink the stroke crosses. "
    "A word the stroke does not cross stays outside [STRIKE], "
    "including a word beside or below cancelled writing."
)
VERTICAL_SUBTRACTION = (
    "In a vertical subtraction, copy every digit of each row from left to right, "
    "including the first digit. The minus stays on its own row. "
    "The line under the rows is a separator. It does not drop a digit, "
    "and a digit with a readable shape is not [unclear]."
)
# Trial 2 still struck the live word, and the subtraction rows were another
# reshuffle of the same digits. Trial 3 uses a different mechanism.
STEMS_ARE_NOT_INK = (
    "The known stems are not ink. Do not copy digits, option letters, or words from a stem into the answer. "
    "If a stem names a set of digits and asks for an arrangement, copy the arrangement written on the page, "
    "including a wrong arrangement."
)
STRIKE_FINAL_CHECK = (
    "Before returning, look again at every word inside [STRIKE]. "
    "If no stroke crosses that word's own letters, remove the markers and leave the word live."
)
STRIKE_ONLY_CROSSED = (
    "Cancel a word only when a stroke crosses that word's own letters. "
    "Do not cancel a word because it is repeated, redundant, or different from the question."
)
ROW_DIGITS_STAY_IN_ROW = (
    "In vertical arithmetic, if the first glyph of a row has a digit's shape, write that digit. "
    "Do not write [unclear] for it. Copy that row's digits only from that row, left to right. "
    "Do not take a digit from the row above or the row below."
)

_STRIKE_ANCHOR = "Do not read a cancellation stroke as a prime or as a minus sign."
_LAYOUT_ANCHOR = "Do not turn a subtraction bar into a fraction."


def trial_prompt(trial: int, base: str) -> str:
    """Each trial starts from sol-5. A discarded trial is not the base of the next."""
    if _STRIKE_ANCHOR not in base or _LAYOUT_ANCHOR not in base:
        raise SystemExit("base prompt is missing an insertion anchor")
    if trial == 1:
        text = base.replace(_STRIKE_ANCHOR, _STRIKE_ANCHOR + "\n" + STRIKE_EXTENT, 1)
        return text.replace(_LAYOUT_ANCHOR, _LAYOUT_ANCHOR + "\n" + VERTICAL_SUBTRACTION, 1)
    if trial == 2:
        text = base.replace(_STRIKE_ANCHOR, _STRIKE_ANCHOR + "\n" + STRIKE_ONLY_CROSSED, 1)
        return text.replace(_LAYOUT_ANCHOR, _LAYOUT_ANCHOR + "\n" + ROW_DIGITS_STAY_IN_ROW, 1)
    if trial == 3:
        if "Known question numbers and stems, for choosing q=N only:" not in base:
            raise SystemExit("base prompt is missing the stem anchor")
        text = base.replace(
            "Known question numbers and stems, for choosing q=N only:",
            STEMS_ARE_NOT_INK + "\n\nKnown question numbers and stems, for choosing q=N only:",
            1,
        )
        return text.replace(
            "Before returning, check the image again:",
            STRIKE_FINAL_CHECK + "\nBefore returning, check the image again:",
            1,
        )
    raise SystemExit(f"unknown trial {trial}")


async def run(trial: int) -> None:
    settings.math_ocr_deployment = DEPLOYMENT
    prompt = trial_prompt(trial, BASE_PROMPT.read_text(encoding="utf-8"))
    image = PAGE.read_bytes()
    file = UploadFileMeta(
        filename=PAGE.name,
        content_type="image/png",
        data=image,
    )
    result = await ocr_single_file(
        file,
        document_type="answer_sheet",
        prompt=prompt,
    )
    out = OUT_ROOT / f"trial-{trial}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "prompt.txt").write_text(prompt, encoding="utf-8")
    (out / "output.md").write_text(result.text or "", encoding="utf-8")
    (out / "output.json").write_text(
        json.dumps(
            {
                "deployment": DEPLOYMENT,
                "confidence": result.confidence,
                "text": result.text,
                "latex": result.latex,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"wrote {out}")
    print(f"deployment={settings.math_ocr_deployment} confidence={result.confidence}")


def main() -> None:
    trial = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    asyncio.run(run(trial))


if __name__ == "__main__":
    main()
