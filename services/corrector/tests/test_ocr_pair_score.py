"""Question pairing and sheet scoring for the normalized OCR pairs."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from eval.metrics import canonicalize, levenshtein  # noqa: E402
from eval.ocr_pair_score import (  # noqa: E402
    named_letters,
    question_pairs,
    score_sheet,
    score_text,
    split_pages,
)


def test_question_cer_uses_text_and_leaves_the_diagram_out():
    ref = "\n".join(
        [
            "File 1: page.png",
            "[TEXT q=8]",
            "Ans 8) 4",
            "[/TEXT]",
            "[DIAGRAM q=8]",
            "a square",
            "[/DIAGRAM]",
        ]
    )
    pred = "\n".join(
        [
            "File 1: page.png",
            "[TEXT q=8]",
            "Ans 8) 4",
            "[/TEXT]",
            "[DIAGRAM q=8]",
            "a square",
            "[/DIAGRAM]",
        ]
    )
    paired, misses = question_pairs(ref, pred)
    assert misses == []
    assert paired == [{"q": "8", "ref": "Ans 8) 4", "pred": "Ans 8) 4"}]


def test_sentence_initial_capital_is_not_a_vertex():
    assert named_letters("A horizontal number line. Point L is at the lower left.") == ["L"]


def test_reworded_diagram_does_not_change_question_cer():
    ref = "\n".join(
        [
            "[TEXT q=8]",
            "Ans 8) 4",
            "[/TEXT]",
            "[DIAGRAM q=8]",
            "Point L is at the lower left. Points L, M.",
            "[/DIAGRAM]",
        ]
    )
    pred = "\n".join(
        [
            "[TEXT q=8]",
            "Ans 8) 4",
            "[/TEXT]",
            "[DIAGRAM q=8]",
            "L sits at the bottom left. The labels L and M are shown.",
            "[/DIAGRAM]",
        ]
    )
    sheet = score_sheet(ref, pred)
    assert sheet["questions"][0]["editDistance"] == 0
    assert sheet["editDistance"] == 0
    row = sheet["diagrams"][0]
    assert row["presence"] == "matched"
    assert row["letters"]["refOnly"] == []
    assert row["letters"]["predOnly"] == []


def test_number_mismatch_is_a_diagram_row_not_question_cer():
    ref = "\n".join(
        [
            "[TEXT q=8]",
            "Ans",
            "[/TEXT]",
            "[DIAGRAM q=8]",
            "Beneath the ticks, the labels read 7,000 from left to right.",
            "[/DIAGRAM]",
        ]
    )
    pred = "\n".join(
        [
            "[TEXT q=8]",
            "Ans",
            "[/TEXT]",
            "[DIAGRAM q=8]",
            "Beneath the ticks, the labels read 7,800 from left to right.",
            "[/DIAGRAM]",
        ]
    )
    sheet = score_sheet(ref, pred)
    assert sheet["questions"][0]["editDistance"] == 0
    assert sheet["editDistance"] == 0
    assert sheet["diagrams"][0]["numbers"]["refOnly"] == ["7000"]
    assert sheet["diagrams"][0]["numbers"]["predOnly"] == ["7800"]


def test_diagram_present_on_one_side_is_not_a_cer_of_one():
    ref = "\n".join(
        [
            "[TEXT q=1]",
            "Ans 1",
            "[/TEXT]",
            "[DIAGRAM q=8]",
            "Point L.",
            "[/DIAGRAM]",
        ]
    )
    pred = "[TEXT q=1]\nAns 1\n[/TEXT]\n"
    sheet = score_sheet(ref, pred)
    assert sheet["editDistance"] == 0
    assert sheet["canonicalCer"] == 0
    assert [question["q"] for question in sheet["questions"]] == ["1"]
    assert sheet["diagrams"][0]["presence"] == "missing_on_pred"
    assert sheet["diagrams"][0]["q"] == "8"


def test_unattributed_and_one_sided_questions_are_not_scored():
    ref = "[TEXT q=7]\n(x+1/3)\n[/TEXT]\n[TEXT q=?]\nAns11\n[/TEXT]"
    pred = "[TEXT q=?]\nAns11 extra\n[/TEXT]"
    paired, misses = question_pairs(ref, pred)
    assert paired == []
    reasons = {(miss["q"], miss["side"], miss["reason"]) for miss in misses}
    assert ("7", "ref", "missing_on_pred") in reasons
    assert ("?", "ref", "unattributed") in reasons
    assert ("?", "pred", "unattributed") in reasons


def test_file_banner_is_outside_the_question_body():
    text = "File 1: page.png\n[TEXT q=1]\nAns 1) 242\n[/TEXT]\n"
    paired, _misses = question_pairs(text, text)
    assert "File 1:" not in paired[0]["ref"]
    assert split_pages("File 1: a\n[TEXT q=1]\nx\n[/TEXT]\nFile 2: b\n")[1].startswith("File 2:")


def test_small_sheet_uses_full_alignment_and_scores_the_shared_question():
    ref = "[TEXT q=1]\n(x+1/3)\n[/TEXT]\n"
    pred = "[TEXT q=1]\n(x+1)\n[/TEXT]\n"
    sheet = score_sheet(ref, pred)
    assert sheet["alignment"] == "full"
    assert sheet["questions"][0]["q"] == "1"
    assert sheet["questions"][0]["editDistance"] == 2
    assert sheet["questions"][0]["canonicalCer"] > 0.2


def test_oversized_sheet_keeps_full_string_distance_and_pages_the_regions():
    ref = "File 1: a\nhello\nFile 2: b\nworld\n"
    pred = "File 1: a\nhello!\nFile 2: b\nworld\n"
    scored = score_text(ref, pred, max_cells=10)
    assert scored["alignment"] == "per-page"
    assert scored["edit_distance"] == levenshtein(canonicalize(ref), canonicalize(pred))
    assert any(region.get("page") == 1 for region in scored["regions"])
