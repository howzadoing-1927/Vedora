"""Re-read an option line when the letter and the choice text cannot be a pair.

The first page transcription stores no coordinates. A mismatch asks the vision
model for a box on that same page, crops the box, and reads the letter again.
The printed choices only decide that the pair is impossible. They do not
supply a replacement letter.
"""

from __future__ import annotations

import io
import logging
import re
from dataclasses import dataclass

from app.ocr import ocr_single_file
from app.schemas import OcrFileResult, UploadFileMeta

logger = logging.getLogger(__name__)

_BLOCK_RE = re.compile(r"\[TEXT q=([^\]]+)\](.*?)\[/TEXT\]", re.DOTALL)
_PART_RE = re.compile(r"\((iv|vi|iii|ii|i|a|b)\)", re.IGNORECASE)
_OPTION_LINE_RE = re.compile(r"\(([A-Da-d])\)\s*([^\n(]+)")
_SEEN_RE = re.compile(r"\(([A-Da-d])\)\s*([IVX]+|\d+|[A-Za-z][^\n(]{0,48})")
_ROMANS = ("VIII", "VII", "VI", "IV", "III", "II", "IX", "V", "I")
_SELECTED_RE = re.compile(r"SELECTED:\s*\(?([A-Da-d])\)?", re.IGNORECASE)

_LOCATE_PROMPT = """Locate one handwritten option on this page.

Question {question}, part {part}.
An opening parenthesis is not the letter C.

Return JSON with text and latex set to the same four numbers:
left top right bottom, fractions of the page from the left and the top.
The box covers that option line and a little ink on either side.

{{"text": "0.10 0.20 0.40 0.28", "latex": "0.10 0.20 0.40 0.28", "confidence": 0.9}}
"""

_REREAD_PROMPT = """This image is a crop of one handwritten option line.

Copy the option letter inside the brackets. An opening parenthesis is not the letter C.
Copy the choice text written after that letter.

Return JSON with text and latex set to LETTER|CHOICE.

{{"text": "D|IV", "latex": "D|IV", "confidence": 0.9}}
"""


@dataclass(frozen=True)
class Choice:
    letter: str
    token: str


@dataclass(frozen=True)
class Mismatch:
    question: str
    part: str
    letter: str
    following: str


def _as_dict(item: object) -> dict:
    if hasattr(item, "model_dump"):
        return item.model_dump()
    if isinstance(item, dict):
        return item
    return {}


def _first_token(text: str) -> str:
    raw = " ".join((text or "").replace("\\", " ").split()).strip(" .,:;")
    upper = raw.upper()
    for roman in _ROMANS:
        if upper == roman or upper.startswith(roman + " "):
            return roman
    if not raw:
        return ""
    return re.split(r"\s+", raw, maxsplit=1)[0].upper()


def legal_choices(question: object) -> dict[str, list[Choice]]:
    """Map a part label to its printed letters. ``*`` is a single MCQ."""
    data = _as_dict(question)
    by_part: dict[str, list[Choice]] = {}
    direct: list[Choice] = []
    for opt in data.get("options") or []:
        if not isinstance(opt, dict):
            continue
        letter = str(opt.get("key") or "").strip().upper()[:1]
        token = _first_token(str(opt.get("text") or ""))
        if letter and token and token not in {"A", "B", "C", "D"}:
            direct.append(Choice(letter, token))
    if direct:
        by_part["*"] = direct
    for part in data.get("subQuestions") or []:
        if not isinstance(part, dict):
            continue
        label = str(part.get("questionNumber") or "").strip().lower().strip("()")
        choices = [
            Choice(match.group(1).upper(), _first_token(match.group(2)))
            for match in _OPTION_LINE_RE.finditer(str(part.get("body") or ""))
        ]
        choices = [choice for choice in choices if choice.token]
        if label and choices:
            by_part[label] = choices
    return by_part


def _catalog(questions: list[object]) -> dict[str, dict[str, list[Choice]]]:
    found: dict[str, dict[str, list[Choice]]] = {}
    for item in questions:
        number = str(_as_dict(item).get("questionNumber") or "").strip()
        choices = legal_choices(item)
        if number and choices:
            found[number] = choices
    return found


def _part_spans(body: str) -> list[tuple[str, int, int]]:
    marks = list(_PART_RE.finditer(body))
    spans: list[tuple[str, int, int]] = []
    for index, mark in enumerate(marks):
        end = marks[index + 1].start() if index + 1 < len(marks) else len(body)
        spans.append((mark.group(1).lower(), mark.end(), end))
    return spans


def find_mismatches(text: str, questions: list[object]) -> list[Mismatch]:
    catalog = _catalog(questions)
    found: list[Mismatch] = []
    for block in _BLOCK_RE.finditer(text or ""):
        question = block.group(1).strip()
        parts = catalog.get(question)
        if not parts:
            continue
        body = block.group(2)
        regions = _part_spans(body) or [("*", 0, len(body))]
        for part, start, end in regions:
            choices = parts.get(part) or (parts.get("*") if part == "*" else None)
            if not choices:
                continue
            by_letter = {choice.letter: choice.token for choice in choices}
            by_token = {choice.token: choice.letter for choice in choices}
            seen = _SEEN_RE.search(body[start:end])
            if not seen:
                continue
            letter = seen.group(1).upper()
            following = _first_token(seen.group(2))
            if letter not in by_letter or following not in by_token:
                continue
            if by_letter[letter] != following:
                found.append(
                    Mismatch(
                        question=question,
                        part=part,
                        letter=letter,
                        following=following,
                    )
                )
    return found


def _box_from_text(raw: str) -> tuple[float, float, float, float] | None:
    nums = re.findall(r"\d+(?:\.\d+)?", raw or "")
    if len(nums) < 4:
        return None
    return _box({"x0": nums[0], "y0": nums[1], "x1": nums[2], "y1": nums[3]})


def _letter_from_text(raw: str) -> dict:
    text = (raw or "").strip()
    if "|" in text:
        letter, _, following = text.partition("|")
        return {"letter": letter.strip(), "following": following.strip()}
    match = re.search(r"\b([A-Da-d])\b", text)
    return {"letter": match.group(1) if match else "", "following": ""}


def _box(payload: dict) -> tuple[float, float, float, float] | None:
    try:
        x0, y0, x1, y1 = (float(payload[key]) for key in ("x0", "y0", "x1", "y1"))
    except (KeyError, TypeError, ValueError):
        return None
    if not (0 <= x0 < x1 <= 1 and 0 <= y0 < y1 <= 1):
        return None
    if (x1 - x0) * (y1 - y0) > 0.5 or x1 - x0 < 0.02 or y1 - y0 < 0.008:
        return None
    return x0, y0, x1, y1


def _crop_box(data: bytes, box: tuple[float, float, float, float]) -> bytes | None:
    from PIL import Image

    image = Image.open(io.BytesIO(data)).convert("RGB")
    width, height = image.size
    x0, y0, x1, y1 = box
    left = int(max(0, (x0 - 0.03) * width))
    top = int(max(0, (y0 - 0.02) * height))
    right = int(min(width, (x1 + 0.03) * width))
    bottom = int(min(height, (y1 + 0.02) * height))
    if right - left < 16 or bottom - top < 16:
        return None
    out = io.BytesIO()
    image.crop((left, top, right, bottom)).save(out, format="PNG")
    return out.getvalue()


def _answer_side(data: bytes) -> bytes:
    from PIL import Image

    image = Image.open(io.BytesIO(data)).convert("RGB")
    width, height = image.size
    out = io.BytesIO()
    image.crop((0, 0, max(1, int(width * 0.52)), height)).save(out, format="PNG")
    return out.getvalue()


def _rewrite_region(region: str, letter: str, following: str = "") -> str:
    seen = _SEEN_RE.search(region)
    if not seen:
        return region
    choice = following.strip() or seen.group(2)
    rewritten = (
        region[: seen.start(1)]
        + letter
        + region[seen.end(1) : seen.start(2)]
        + choice
        + region[seen.end(2) :]
    )
    if _SELECTED_RE.search(rewritten):
        return _SELECTED_RE.sub(f"SELECTED: {letter}", rewritten, count=1)
    return rewritten.rstrip() + f"\nSELECTED: {letter}\n"


def apply_letter(text: str, mismatch: Mismatch, letter: str, following: str = "") -> str:
    """Replace this part with the crop reading. The first read of the part is not kept."""

    def replacer(body: str) -> str:
        regions = _part_spans(body)
        if not regions:
            return _rewrite_region(body, letter, following) if mismatch.part == "*" else body
        chunks: list[str] = []
        cursor = 0
        for part, start, end in regions:
            chunks.append(body[cursor:start])
            region = body[start:end]
            chunks.append(
                _rewrite_region(region, letter, following) if part == mismatch.part else region
            )
            cursor = end
        chunks.append(body[cursor:])
        return "".join(chunks)

    return _BLOCK_RE.sub(
        lambda match: match.group(0)
        if match.group(1).strip() != mismatch.question
        else f"[TEXT q={match.group(1)}]{replacer(match.group(2))}[/TEXT]",
        text,
    )


async def _read_text(data: bytes, prompt: str) -> str:
    upload = UploadFileMeta(filename="option-crop.png", content_type="image/png", data=data)
    result = await ocr_single_file(upload, document_type="answer_sheet", prompt=prompt)
    return (result.text or result.latex or "").strip()


async def repair_option_mismatches(
    page: UploadFileMeta,
    ocr: OcrFileResult,
    questions: list[object],
) -> OcrFileResult:
    text = ocr.text or ""
    latex = ocr.latex or ""
    mismatches = find_mismatches(text, questions) or find_mismatches(latex, questions)
    if not mismatches:
        return ocr
    source_page = page.unwhitened or page.data
    if page.unwhitened is None:
        logger.warning("option recrop has no pre-whiten page; cropping the whitened page")
    for mismatch in mismatches:
        logger.info(
            "option mismatch q=%s part=%s letter=%s following=%s",
            mismatch.question,
            mismatch.part,
            mismatch.letter,
            mismatch.following,
        )
        try:
            located = await _read_text(
                page.data,
                _LOCATE_PROMPT.format(question=mismatch.question, part=mismatch.part),
            )
            box = _box_from_text(located)
            crop = _crop_box(source_page, box) if box else None
            kept = "unwhitened" if page.unwhitened is not None else "whitened"
            source = f"{kept}-box" if crop is not None else f"{kept}-answer-side"
            if crop is None:
                crop = _answer_side(source_page)
            reread = _letter_from_text(await _read_text(crop, _REREAD_PROMPT))
        except Exception as exc:  # noqa: BLE001 — a failed recrop keeps the first read
            logger.warning("option recrop failed q=%s part=%s: %s", mismatch.question, mismatch.part, exc)
            continue
        letter = str(reread.get("letter") or "").strip().upper()[:1]
        following = str(reread.get("following") or "").strip()
        if not letter:
            logger.info("option reread q=%s part=%s via=%s empty; keeping first read", mismatch.question, mismatch.part, source)
            continue
        logger.info(
            "option reread q=%s part=%s via=%s letter=%s following=%s",
            mismatch.question,
            mismatch.part,
            source,
            letter,
            following,
        )
        if text:
            text = apply_letter(text, mismatch, letter, following)
        if latex:
            latex = apply_letter(latex, mismatch, letter, following)
    return OcrFileResult(text=text, latex=latex, confidence=ocr.confidence)
