"""Preamble strip, strike-closer alias, and folder pairing for OCR ground truth."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from eval.metrics import canonicalize  # noqa: E402
from eval.ocr_pair_prep import (  # noqa: E402
    alias_strike_closers,
    discover_pairs,
    prepare_side,
    strip_preamble,
)

_HEADER = """# Sheet+OCR

Source: `sheet.pdf`
Paper: os-corrector-test
Pages: 1

Correct the OCR below. Keep `[DIAGRAM]` and `[STRIKE]` markers.

---

"""


def test_strip_preamble_keeps_file_banner_and_body():
    body, stripped = strip_preamble(_HEADER + "File 1: page.png\n[TEXT q=1]\nAns 1) 242\n[/TEXT]\n")
    assert stripped
    assert body.startswith("File 1: page.png")
    assert "Correct the OCR below" not in body
    assert "Ans 1) 242" in body


def test_strip_preamble_refuses_to_cut_without_marker():
    raw = "File 1: page.png\nAns 1) 242\n"
    body, stripped = strip_preamble(raw)
    assert stripped is False
    assert body == raw


def test_alias_maps_every_nonstandard_closer_and_keeps_the_span():
    text = "[STRIKE]2,000[/STRIKE] [STRIKE]bx[UNSTRIKE] [STRIKE]2[/ENDSTRIKE]"
    aliased, count = alias_strike_closers(text)
    assert count == 3
    assert aliased == (
        "[STRIKE]2,000[ENDSTRIKE] [STRIKE]bx[ENDSTRIKE] [STRIKE]2[ENDSTRIKE]"
    )


def test_prepare_side_canonicalizes_after_alias_and_is_idempotent():
    raw = _HEADER + r"File 1: page.png" + "\n" + r"\(\dfrac{dy}{dx}\) [STRIKE]2[/ENDSTRIKE]" + "\n"
    side = prepare_side(raw)
    assert side.preamble_stripped
    assert side.closers_aliased == 1
    assert "[ENDSTRIKE]" in side.readable
    assert r"\dfrac" not in side.canonical
    assert r"\(" not in side.canonical
    assert r"\frac{dy}{dx}" in side.canonical
    assert canonicalize(side.canonical) == side.canonical
    assert side.strike_openers == 1


def test_discover_pairs_on_the_accuracy_pack():
    root = Path("/Users/prakharagarwal/OCR-accuracy-check")
    if not root.is_dir():
        return
    pairs, problems = discover_pairs(root)
    assert len(pairs) == 28
    assert problems == []
    student10 = next(pair for pair in pairs if pair.sheet == "Student10_CorrectorTest")
    assert student10.pred.name == "Student10_CorrectorTest+OCR.md"
    assert student10.ref.name == "Student10_CorrectorTest+OCR copy.md"
    better = next(pair for pair in pairs if pair.sheet == "DifferentialSolutionBetter")
    assert better.ref.name == "corrected-ground-truth.md"
    worse = next(pair for pair in pairs if pair.sheet == "DifferentialSolutionWorse")
    assert worse.ref.name == "DifferentialSolutionWorse+OCRCorrect.md"
