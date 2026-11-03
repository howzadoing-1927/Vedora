from __future__ import annotations

import asyncio
import json

from app.stream_utils import completed_with_heartbeat, emit_heartbeat, heartbeat_while


def test_heartbeat_while_yields_during_long_task():
    events: list[str | int] = []

    async def slow() -> int:
        await asyncio.sleep(0.05)
        return 42

    async def collect():
        async for item in heartbeat_while(slow(), message="Working…", interval=0.01):
            events.append(item)

    asyncio.run(collect())

    assert events[-1] == 42
    assert any(isinstance(item, str) for item in events[:-1])


def test_emit_heartbeat_json():
    line = emit_heartbeat("Still processing…")
    parsed = json.loads(line.strip())
    assert parsed == {"type": "heartbeat", "stage": "Still processing…"}


def test_completed_with_heartbeat_emits_while_tasks_are_still_running():
    events: list[object] = []

    async def slow() -> str:
        await asyncio.sleep(0.05)
        return "done"

    async def collect():
        task = asyncio.create_task(slow())
        async for item in completed_with_heartbeat(
            [task],
            message="Still marking…",
            interval=0.01,
            node="mark_answers",
        ):
            events.append(item)

    asyncio.run(collect())

    assert events[-1] == "done"
    heartbeats = [item for item in events[:-1] if isinstance(item, str)]
    assert heartbeats
    parsed = json.loads(heartbeats[0])
    assert parsed["type"] == "heartbeat"
    assert parsed["node"] == "mark_answers"
    assert parsed["stage"] == "Still marking…"
