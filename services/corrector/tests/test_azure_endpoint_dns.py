"""DNS fail-fast for Azure OpenAI endpoint resolution."""

from __future__ import annotations

import socket
from unittest import mock

import pytest

from app.llm import assert_azure_endpoint_resolvable, settings


def test_assert_azure_endpoint_resolvable_ok(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "azure_openai_endpoint", "https://example.openai.azure.com/")
    monkeypatch.setattr(settings, "azure_openai_instance", "")
    with mock.patch("app.llm.socket.getaddrinfo", return_value=[(None, None, None, None, ("1.2.3.4", 443))]):
        assert assert_azure_endpoint_resolvable() == "https://example.openai.azure.com"


def test_assert_azure_endpoint_resolvable_dns_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "azure_openai_endpoint", "https://broken.openai.azure.com/")
    monkeypatch.setattr(settings, "azure_openai_instance", "")
    with mock.patch(
        "app.llm.socket.getaddrinfo",
        side_effect=socket.gaierror(-2, "Name or service not known"),
    ):
        with pytest.raises(RuntimeError, match="does not resolve"):
            assert_azure_endpoint_resolvable()


def test_instance_full_hostname(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "azure_openai_endpoint", "")
    monkeypatch.setattr(settings, "azure_openai_instance", "my-aoai.openai.azure.com")
    with mock.patch("app.llm.socket.getaddrinfo", return_value=[(None, None, None, None, ("1.2.3.4", 443))]):
        assert assert_azure_endpoint_resolvable() == "https://my-aoai.openai.azure.com"
