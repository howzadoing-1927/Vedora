"""Placement keeps the solution prose and only inserts markers."""

import asyncio
from unittest.mock import AsyncMock, patch

from app.concept_anchors import (
    MarkerPlacement,
    accept_placement,
    anchor_concepts,
    render_placement_prompt,
)


def test_accept_placement_rejects_rewritten_prose():
    original = "Use the chain rule. Then multiply by 2x."
    rewritten = "Use the chain rule. [[c0]] Then multiply by 3x. [[c1]]"
    assert accept_placement(original, rewritten, 2) is None


def test_transplant_drops_a_stray_period_and_keeps_the_original():
    from app.concept_anchors import strip_concept_markers, transplant_markers

    original = r"The principal value lies in \[ -90^\circ \le \theta \le 90^\circ. \]"
    marked = original.replace(r"90^\circ. \]", r"90^\circ. \] [[c0]].")
    placed = transplant_markers(original, marked, 1)
    assert placed is not None
    assert "[[c0]]" in placed
    assert strip_concept_markers(placed) == strip_concept_markers(original)


def test_accept_placement_keeps_identical_prose():
    original = "Use the chain rule. Then multiply by 2x."
    marked = "Use the chain rule. [[c0]] Then multiply by 2x. [[c1]]"
    assert accept_placement(original, marked, 2) == marked


def test_prompt_asks_for_inline_markers():
    prompt = render_placement_prompt(
        "Use the chain rule.",
        [("chain rule", "The sine wraps x squared.")],
    )
    assert "[[c0]]" in prompt
    assert "Do not put the markers in a list at the end." in prompt
    assert "chain rule: The sine wraps x squared." in prompt


def test_anchor_retries_once_then_keeps_the_original():
    original = "Use the chain rule. Then multiply by 2x."
    with patch(
        "app.concept_anchors.structured",
        new_callable=AsyncMock,
        return_value=MarkerPlacement(solution="A different solution. [[c0]]"),
    ) as mock_structured:
        placed = asyncio.run(anchor_concepts(original, [("chain rule", "used here")]))
    assert mock_structured.await_count == 2
    assert placed == original
    assert "[[c0]]" not in placed
