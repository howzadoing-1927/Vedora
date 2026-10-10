#!/usr/bin/env python3
"""Twelve single-shot gpt-6.1-sol calls for the Student 10 Q10 diagnostic.

Conditions are not combined. Each call is one HTTP request. A failure is
stored and is not replaced by another request.

Run from services/corrector:
    PYTHONPATH=. python3 eval/ocr-gt/run_q10_diagnostic.py
"""

from __future__ import annotations

import base64
import hashlib
import json
import sys
import time
from pathlib import Path

import httpx
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.llm import get_ocr_config  # noqa: E402
from app.ocr import (  # noqa: E402
    OCR_DEFAULT_REASONING_MAX_OUTPUT_TOKENS,
    apply_ocr_reasoning,
    ocr_request_timeout,
)

PACK = Path(__file__).resolve().parent / "best-sol-pack" / "Student10_CorrectorTest"
BASE_PROMPT_PATH = PACK / "prompt.txt"
PAGE_PATH = PACK / "pages" / "page-01-Student10_CorrectorTest-page-1-preprocessed.png"
OUT = Path(__file__).resolve().parent / "sol-student10" / "q10-diagnostic"

DEPLOYMENT = "gpt-6.1-sol"
REASONING = "medium"
CROP_BOX = (20, 1300, 480, 1500)  # left, top, right, bottom. Q10 ink is inside.

D_PARAGRAPH = (
    "For handwritten numbers, identify each visible digit at its own position before joining the digits into a number. "
    "In vertical arithmetic, read each row independently. "
    "Do not select or change a digit because of the question’s permitted digits, largest/smallest-number requirements, the other rows, or the written result. "
    "For a difficult glyph, inspect its visible loops, openings, stems, and tails. "
    "Compare it with other examples of the same handwriting on this page using shape only. "
    "Faint ink is still ink: inspect faint stroke continuations before using [unclear]. "
    "Dense or retraced ink does not automatically mean a character is cancelled or unreadable. "
    "If the visible strokes still do not distinguish the character, use [unclear] for that character only and preserve the rest of the row."
)

_STEM_SENTENCE = "The known stems below are only for choosing N. Do not copy a stem into the answer.\n"
_STEM_HEADER = "Known question numbers and stems, for choosing q=N only:\n"
_LAYOUT_ANCHOR = "Do not turn a subtraction bar into a fraction."
_ORDER = ["A", "B", "C", "D"] * 3


def prompt_a(base: str) -> str:
    return base


def prompt_b(base: str) -> str:
    if _STEM_SENTENCE not in base or _STEM_HEADER not in base:
        raise SystemExit("prompt is missing the stem block")
    text = base.replace(_STEM_SENTENCE, "", 1)
    header_at = text.find(_STEM_HEADER)
    output_at = text.find("\nOUTPUT\n", header_at)
    if header_at < 0 or output_at < 0:
        raise SystemExit("could not locate the stem JSON")
    return text[:header_at] + text[output_at + 1 :]


def prompt_d(base: str) -> str:
    if _LAYOUT_ANCHOR not in base:
        raise SystemExit("prompt is missing the vertical-arithmetic anchor")
    return base.replace(_LAYOUT_ANCHOR, _LAYOUT_ANCHOR + "\n\n" + D_PARAGRAPH, 1)


def save_crop(page: Image.Image) -> Path:
    crop = page.crop(CROP_BOX)
    path = OUT / "crop-q10.png"
    crop.save(path, format="PNG")
    return path


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def image_part(data: bytes) -> dict:
    data_url = "data:image/png;base64," + base64.b64encode(data).decode("ascii")
    return {"type": "input_image", "image_url": data_url}


def one_call(*, prompt: str, image: bytes, filename: str, config: dict) -> dict:
    body = {
        "model": DEPLOYMENT,
        "input": [
            {
                "role": "user",
                "content": [
                    {"type": "input_text", "text": prompt},
                    image_part(image),
                ],
            }
        ],
        "text": {"format": {"type": "json_object"}},
    }
    apply_ocr_reasoning(body, REASONING)
    url = f"{config['endpoint']}/openai/v1/responses?api-version={config['api_version']}"
    headers = {"api-key": config["api_key"], "Content-Type": "application/json"}
    timeout = ocr_request_timeout(config, reasoning=True, attempt=1)
    started = time.perf_counter()
    record: dict = {
        "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "settings": {
            "deployment": DEPLOYMENT,
            "reasoning_effort": REASONING,
            "max_output_tokens": OCR_DEFAULT_REASONING_MAX_OUTPUT_TOKENS,
            "temperature": None,
            "image_detail": None,
            "image_order": "text_then_image",
            "output_format": "json_object",
        },
    }
    try:
        response = httpx.post(url, headers=headers, json=body, timeout=timeout)
    except Exception as exc:  # noqa: BLE001 — record the transport failure, do not retry
        record["latency_s"] = round(time.perf_counter() - started, 3)
        record["completion"] = "transport_error"
        record["error"] = f"{type(exc).__name__}: {exc}"
        return record
    record["latency_s"] = round(time.perf_counter() - started, 3)
    record["http_status"] = response.status_code
    try:
        payload = response.json()
    except Exception as exc:  # noqa: BLE001
        record["completion"] = "non_json"
        record["error"] = f"{type(exc).__name__}: {exc}"
        record["raw_text"] = response.text[:8000]
        return record
    record["raw_response"] = payload
    usage = payload.get("usage")
    if usage is not None:
        record["usage"] = usage
    if response.status_code != 200:
        record["completion"] = "http_error"
        return record
    record["completion"] = "ok"
    return record


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    base = BASE_PROMPT_PATH.read_text(encoding="utf-8")
    prompts = {"A": prompt_a(base), "B": prompt_b(base), "C": prompt_a(base), "D": prompt_d(base)}
    for key, text in prompts.items():
        (OUT / f"prompt-{key}.txt").write_text(text, encoding="utf-8")

    page = Image.open(PAGE_PATH)
    if page.size != (1429, 2048):
        raise SystemExit(f"unexpected page size {page.size}")
    crop_path = save_crop(page)
    page_bytes = PAGE_PATH.read_bytes()
    crop_bytes = crop_path.read_bytes()

    config = get_ocr_config()
    manifest = {
        "deployment": DEPLOYMENT,
        "page": str(PAGE_PATH),
        "page_sha256": sha256(page_bytes),
        "page_size": [1429, 2048],
        "crop_box": {"left": 20, "top": 1300, "right": 480, "bottom": 1500},
        "crop_adjusted": False,
        "crop_sha256": sha256(crop_bytes),
        "prompt_sha256": {key: sha256(text.encode("utf-8")) for key, text in prompts.items()},
        "order": _ORDER,
        "note": "Crop bounds were not moved. Q10 label, minus, three rows, and bar are inside the box.",
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    for index, condition in enumerate(_ORDER, start=1):
        image = crop_bytes if condition == "C" else page_bytes
        filename = crop_path.name if condition == "C" else PAGE_PATH.name
        print(f"call {index:02d} {condition}", flush=True)
        record = one_call(prompt=prompts[condition], image=image, filename=filename, config=config)
        record["call"] = index
        record["condition"] = condition
        record["repetition"] = (index - 1) // 4 + 1
        record["image"] = filename
        record["image_sha256"] = sha256(image)
        record["prompt_sha256"] = manifest["prompt_sha256"][condition]
        if condition == "C":
            record["crop_box"] = manifest["crop_box"]
        path = OUT / f"call-{index:02d}-{condition}.json"
        path.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"  {record.get('completion')} status={record.get('http_status')} latency={record.get('latency_s')}", flush=True)


if __name__ == "__main__":
    main()
