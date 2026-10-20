"""Impossible option pairs trigger a letter repair, not a stem correction."""

from app.option_recrop import Mismatch, apply_letter, find_mismatches

Q29 = {
    "questionNumber": "29",
    "subQuestions": [
        {
            "questionNumber": "(i)",
            "body": "(A) I\n(B) II\n(C) III\n(D) IV",
        },
        {
            "questionNumber": "(ii)",
            "body": "(A) move along i\n(B) move along -i\n(C) accelerate along i\n(D) accelerate along -i",
        },
    ],
}

PAGE = """[TEXT q=29]
(29) (i) (c) IV
SELECTED: c
(ii) (D) accelerate along -i
SELECTED: D
[/TEXT]
"""


def test_parenthesis_read_as_c_is_a_mismatch():
    found = find_mismatches(PAGE, [Q29])
    assert found == [Mismatch(question="29", part="i", letter="C", following="IV")]


def test_matching_pair_is_left_alone():
    text = PAGE.replace("(c) IV", "(D) IV").replace("SELECTED: c", "SELECTED: D")
    assert find_mismatches(text, [Q29]) == []


def test_crop_reading_replaces_the_first_read_even_when_not_a_printed_pair():
    page = PAGE.replace("(c) IV", "(c) II")
    repaired = apply_letter(page, Mismatch("29", "i", "C", "II"), "C", "(D) IV")
    assert "(C) (D) IV" in repaired
    assert "SELECTED: C" in repaired
    assert "(c) II" not in repaired
    assert "(ii) (D) accelerate" in repaired


def test_resolved_crop_replaces_letter_and_choice():
    repaired = apply_letter(PAGE, Mismatch("29", "i", "C", "IV"), "D", "IV")
    assert "(D) IV" in repaired
    assert "SELECTED: D" in repaired
    assert "(ii) (D) accelerate" in repaired
