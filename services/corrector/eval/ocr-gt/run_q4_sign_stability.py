#!/usr/bin/env python3
"""Three unchanged gpt-6.1-sol calls on Differential Solution Worse page 3.

One HTTP request each. A failure is stored and is not replaced.

Run from services/corrector:
    PYTHONPATH=. python3 eval/ocr-gt/run_q4_sign_stability.py
"""

from __future__ import annotations

import base64
import hashlib
import json
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.llm import get_ocr_config  # noqa: E402
from app.ocr import (  # noqa: E402
    OCR_DEFAULT_REASONING_MAX_OUTPUT_TOKENS,
    _parse_ocr_response,
    apply_ocr_reasoning,
    ocr_request_timeout,
)

HERE = Path(__file__).resolve().parent
PACK = HERE / "best-sol-pack" / "DifferentialSolutionWorse"
PROMPT_PATH = PACK / "prompt.txt"
PAGE_PATH = PACK / "pages" / "page-03-DifferentialSolutionWorse-page-3-preprocessed.png"
OUT = HERE / "sol-worse" / "q4-sign-stability"

DEPLOYMENT = "gpt-6.1-sol"
REASONING = "medium"
CALLS = 3


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def one_call(*, prompt: str, image: bytes, config: dict) -> dict:
    data_url = "data:image/png;base64," + base64.b64encode(image).decode("ascii")
    body = {
        "model": DEPLOYMENT,
        "input": [
            {
                "role": "user",
                "content": [
                    {"type": "input_text", "text": prompt},
                    {"type": "input_image", "image_url": data_url},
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
        record["raw_text"] = response.text[:4000]
        return record
    usage = payload.get("usage")
    if usage is not None:
        record["usage"] = usage
    if response.status_code != 200:
        record["completion"] = "http_error"
        record["error"] = json.dumps(payload)[:4000]
        return record
    try:
        parsed = _parse_ocr_response(payload)
    except Exception as exc:  # noqa: BLE001
        record["completion"] = "parse_error"
        record["error"] = f"{type(exc).__name__}: {exc}"
        return record
    record["completion"] = "ok"
    record["confidence"] = parsed.confidence
    record["text"] = parsed.text or ""
    record["latex"] = parsed.latex or ""
    return record


def sign_report(text: str) -> dict:
    text = text.replace("\u2212", "-")
    start = text.find("Q4")
    if start < 0:
        start = text.lower().find("q4")
    chunk = text[start:] if start >= 0 else text
    derivative = ""
    for line in chunk.splitlines():
        if r"\frac{d}{dx}" in line or r"\frac{d}{dx}" in line.replace(" ", ""):
            derivative = line.strip()
            break
    if not derivative:
        for line in chunk.splitlines():
            if "log(a+" in line or "log(a-" in line:
                if "dy" in line and "dx" in line:
                    derivative = line.strip()
                    break
    return {
        "a_plus_bx": chunk.count("a+bx"),
        "a_minus_bx": chunk.count("a-bx"),
        "derivative_line": derivative,
        "derivative_sign": (
            "a+bx" if "log(a+bx)" in derivative else "a-bx" if "log(a-bx)" in derivative else "not_found"
        ),
    }


def main() -> None:
    prompt_path = Path(sys.argv[1]) if len(sys.argv) > 1 else PROMPT_PATH
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else OUT
    out.mkdir(parents=True, exist_ok=True)
    prompt = prompt_path.read_text(encoding="utf-8")
    image = PAGE_PATH.read_bytes()
    (out / "prompt.txt").write_text(prompt, encoding="utf-8")
    config = get_ocr_config()
    summary = []
    for index in range(1, CALLS + 1):
        print(f"call {index}", flush=True)
        record = one_call(prompt=prompt, image=image, config=config)
        record["call"] = index
        text = record.get("text") or ""
        latex = record.get("latex") or ""
        record["text_signs"] = sign_report(text) if text else None
        record["latex_signs"] = sign_report(latex) if latex else None
        path = out / f"call-{index}.json"
        path.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        if text:
            (out / f"call-{index}.md").write_text(text if text.endswith("\n") else text + "\n", encoding="utf-8")
        signs = record.get("latex_signs") or record.get("text_signs") or {}
        print(
            f"  {record.get('completion')} status={record.get('http_status')} "
            f"sign={signs.get('derivative_sign')} latency={record.get('latency_s')}",
            flush=True,
        )
        summary.append(
            {
                "call": index,
                "completion": record.get("completion"),
                "http_status": record.get("http_status"),
                "confidence": record.get("confidence"),
                "latency_s": record.get("latency_s"),
                "text_signs": record.get("text_signs"),
                "latex_signs": record.get("latex_signs"),
            }
        )
    manifest = {
        "deployment": DEPLOYMENT,
        "reasoning_effort": REASONING,
        "prompt": str(prompt_path),
        "prompt_sha256": sha256(prompt.encode("utf-8")),
        "page": str(PAGE_PATH),
        "page_sha256": sha256(image),
        "calls": CALLS,
        "retries": False,
        "summary": summary,
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2), flush=True)


if __name__ == "__main__":
    main()
