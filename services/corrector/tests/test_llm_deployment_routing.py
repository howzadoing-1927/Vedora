"""Per-call Azure deployment routing for structured() calls."""

from __future__ import annotations

import asyncio

import app.llm as llm
import app.ocr as ocr_module
from app.llm import (
    diagram_describe_deployment,
    get_chat_llm,
    get_llm_for,
    settings,
    solver_deployment,
)
from app.ocr import ocr_single_file
from app.schemas import UploadFileMeta


def test_default_args_reuse_the_shared_chat_client(monkeypatch):
    monkeypatch.setattr(llm, "_llm", object())
    assert get_llm_for() is get_chat_llm()
    assert get_llm_for(settings.azure_openai_deployment) is get_chat_llm()
    assert get_llm_for("") is get_chat_llm()


def test_other_deployments_get_their_own_cached_client(monkeypatch):
    built: list[tuple[str, str]] = []

    def fake_build(deployment: str, api_version: str):
        built.append((deployment, api_version))
        return object()

    monkeypatch.setattr(llm, "_build_llm", fake_build)
    monkeypatch.setattr(llm, "_llm_by_deployment", {})

    first = get_llm_for("vision-model", "preview")
    second = get_llm_for("vision-model", "preview")
    assert first is second
    assert built == [("vision-model", "preview")]

    get_llm_for("another-model", "preview")
    assert len(built) == 2


def test_describe_deployment_stays_on_mini_when_answer_sheet_ocr_changes(monkeypatch):
    monkeypatch.setattr(settings, "diagram_describe_deployment", "big-vision")
    monkeypatch.setattr(settings, "diagram_describe_api_version", "2025-01-01")
    assert diagram_describe_deployment() == ("big-vision", "2025-01-01")

    monkeypatch.setattr(settings, "diagram_describe_deployment", "")
    monkeypatch.setattr(settings, "math_ocr_deployment", "gpt-6.1-sol")
    monkeypatch.setattr(settings, "math_ocr_azure_api_version", "preview")
    assert diagram_describe_deployment() == ("gpt-5.4-mini", "preview")


def test_question_paper_ocr_stays_on_mini_when_answer_sheets_use_sol(monkeypatch):
    sent: list[str] = []

    class _Response:
        status_code = 200
        headers: dict = {}

        def json(self):
            return {
                "output": [
                    {
                        "type": "message",
                        "content": [
                            {
                                "type": "output_text",
                                "text": '{"text": "ok", "latex": "", "confidence": 0.9}',
                            }
                        ],
                    }
                ]
            }

        def raise_for_status(self):
            return None

    class _Client:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def post(self, url, headers=None, json=None, timeout=None):
            sent.append((json or {}).get("model"))
            return _Response()

    monkeypatch.setattr(ocr_module.httpx, "AsyncClient", _Client)
    monkeypatch.setattr(
        ocr_module,
        "get_ocr_config",
        lambda: {
            "endpoint": "https://example.test",
            "api_version": "preview",
            "deployment": "gpt-6.1-sol",
            "api_key": "k",
            "timeout_ms": 60_000,
        },
    )
    monkeypatch.setattr(ocr_module, "write_trace", lambda *a, **k: None)
    monkeypatch.setattr(settings, "math_ocr_deployment", "gpt-6.1-sol")
    page = UploadFileMeta(filename="paper.png", content_type="image/png", data=b"x")
    asyncio.run(ocr_single_file(page, document_type="default"))
    asyncio.run(ocr_single_file(page, document_type="answer_sheet"))
    assert sent == ["gpt-5.4-mini", "gpt-6.1-sol"]


def test_solver_deployment_defaults_to_gpt_54_mini_with_chat_api_version(monkeypatch):
    monkeypatch.setattr(settings, "solver_deployment", "gpt-5.4-mini")
    monkeypatch.setattr(settings, "solver_api_version", "")
    monkeypatch.setattr(settings, "azure_openai_api_version", "2024-08-01-preview")
    assert solver_deployment() == ("gpt-5.4-mini", "2024-08-01-preview")


def test_solver_deployment_uses_explicit_override(monkeypatch):
    monkeypatch.setattr(settings, "solver_deployment", "gpt-5.4")
    monkeypatch.setattr(settings, "solver_api_version", "2025-01-01-preview")
    assert solver_deployment() == ("gpt-5.4", "2025-01-01-preview")


def test_solver_deployment_empty_falls_back_to_gpt_54_mini(monkeypatch):
    monkeypatch.setattr(settings, "solver_deployment", "  ")
    monkeypatch.setattr(settings, "solver_api_version", "")
    monkeypatch.setattr(settings, "azure_openai_api_version", "2024-08-01-preview")
    assert solver_deployment() == ("gpt-5.4-mini", "2024-08-01-preview")
