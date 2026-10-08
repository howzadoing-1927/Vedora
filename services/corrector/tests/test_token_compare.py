"""Fixtures for the token comparator. Synthetic cases are marked synthetic."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from eval.token_compare import (  # noqa: E402
    compare_documents,
    compare_question,
    tokenize,
    walk_tokens,
)

# Real spans from Differential Solution Better, question 4.
Q4_NUMERATOR_FRACTION = (
    r"\frac{x\frac{dy}{dx}-y}{x^{[STRIKE]2[ENDSTRIKE]}}"
)
Q4_CANCELLED_TERMS = (
    r"\frac{a+[STRIKE]bx[ENDSTRIKE]-[STRIKE]bx[ENDSTRIKE]}"
    r"{[STRIKE]x[ENDSTRIKE](a+bx)}"
)
# Real span from page 5. The exponent braces are missing.
Q5_STRUCK_EXPONENT = (
    r"-\frac{y^[STRIKE]2[ENDSTRIKE]\ loga}{\sqrt{1-t^2}}"
)


def test_heading_dbs_matches_undotted_form():
    assert compare_question("D.B.S", "DBS")["status"] == "equivalent"
    assert compare_question("D.B.S.", "DBS")["status"] == "equivalent"
    assert compare_question("Again D.B.S", "Again DBS")["status"] == "equivalent"


def test_dbs_and_sbs_stay_different():
    result = compare_question("D.B.S", "S.B.S")
    assert result["status"] == "different"
    assert result["unresolved"] == []


def test_derivative_slash_matches_frac():
    assert compare_question("dy/dx", r"\frac{dy}{dx}")["status"] == "equivalent"
    assert compare_question("d^{2}y/dx^{2}", r"\frac{d^{2}y}{dx^{2}}")["status"] == "equivalent"
    assert compare_question(r"3\pi/4 dy/dx", r"\frac{3\pi}{4} \frac{dy}{dx}")["status"] == "equivalent"


def test_different_denominators_stay_different():
    assert compare_question("dy/dx", "dy/dt")["status"] == "different"


def test_fraction_is_not_its_numerator_synthetic():
    assert compare_question(r"\frac{1}{3}", "1")["status"] == "different"
    assert compare_question("1/3", "1")["status"] == "different"


def test_slash_does_not_swallow_a_following_sum_synthetic():
    assert compare_question("a/b + c", "a/(b+c)")["status"] == "different"


def test_unbraced_frac_digits_are_one_each_synthetic():
    assert compare_question(r"\frac12", r"\frac{1}{2}")["status"] == "equivalent"
    assert compare_question(r"\frac12", "1/2")["status"] == "equivalent"
    assert compare_question(r"\frac123", r"\frac{1}{2}3")["status"] == "equivalent"


def test_fractions_are_not_simplified_synthetic():
    assert compare_question("2/4", "1/2")["status"] == "different"
    assert compare_question("2/4", "1/2")["status"] == "different"


def test_q4_struck_fractions_parse_without_leaking_frac():
    for raw in (Q4_NUMERATOR_FRACTION, Q4_CANCELLED_TERMS):
        tokens = list(walk_tokens(tokenize(raw).tokens))
        assert any(token.kind == "fraction" for token in tokens)
        assert not any(token.kind == "word" and token.key[1] == "frac" for token in tokens)
        assert not any(token.kind == "unresolved" for token in tokens)
    cancelled = list(walk_tokens(tokenize(Q4_CANCELLED_TERMS).tokens))
    struck = [token for token in cancelled if token.struck and token.kind == "word"]
    assert {token.key[1] for token in struck} >= {"bx", "x"}


def test_q5_struck_exponent_is_recovered_not_leaked():
    tokens = list(walk_tokens(tokenize(Q5_STRUCK_EXPONENT).tokens))
    assert not any(token.kind == "word" and token.key[1] == "frac" for token in tokens)
    assert any(token.kind == "fraction" for token in tokens)
    assert any(token.recovery == "struck_script_without_braces" for token in tokens)
    assert not any(token.kind == "unresolved" for token in tokens)
    braced = r"-\frac{y^{[STRIKE]2[ENDSTRIKE]}\ loga}{\sqrt{1-t^2}}"
    assert compare_question(Q5_STRUCK_EXPONENT, braced)["status"] == "equivalent"


def test_nested_frac_with_balanced_braces_is_one_fraction_synthetic():
    tokens = tokenize(r"\frac{\frac{1}{2}}{3}").tokens
    assert len(tokens) == 1
    assert tokens[0].kind == "fraction"
    assert tokens[0].numerator[0].kind == "fraction"


def test_frac_arguments_may_be_split_across_lines_synthetic():
    raw = "\\frac{[1+(\\frac{dy}{dx})^2]^{3/2}}\n{\\frac{d^2y}{dx^2}}"
    tokens = list(walk_tokens(tokenize(raw).tokens))
    assert any(token.kind == "fraction" for token in tokens)
    assert not any(token.kind == "unresolved" for token in tokens)


def test_unclosed_nested_frac_is_unresolved_synthetic():
    result = compare_question(r"\frac{\frac{1}{2}", r"\frac{1}{2}")
    assert result["status"] == "incomplete"
    assert result["unresolved"]
    assert result["unresolved"][0]["reason"] == "ambiguous_fraction_boundaries"
    tokens = list(walk_tokens(tokenize(r"\frac{\frac{1}{2}").tokens))
    assert not any(token.kind == "word" and token.key[1] == "frac" for token in tokens)


def test_banner_on_one_side_is_not_student_content():
    ref = "\n".join(
        [
            "[TEXT q=4]",
            "Again D.B.S",
            "File 4: DifferentialSolutionBetter-page-4-preprocessed.png",
            "dy/dx",
            "[/TEXT]",
        ]
    )
    pred = "\n".join(
        [
            "[TEXT q=4]",
            "Again D.B.S",
            "dy/dx",
            "[/TEXT]",
        ]
    )
    sheet = compare_documents(ref, pred, correct_reference=False)
    question = sheet["questions"][0]
    assert question["status"] == "equivalent"
    assert question["differences"] == []
    assert sheet["banners_removed"]["ref"][0]["question"] == "4"
    assert sheet["banners_removed"]["pred"] == []
    spaced = "File 1: Class 10 Student Answer-page-1-preprocessed.png"
    assert tokenize(spaced).banners[0]["text"] == spaced
    assert tokenize(spaced).tokens == []


def test_student_sentence_that_mentions_a_filename_is_kept_synthetic():
    tokens = tokenize("see file.png in the notes").tokens
    words = [token.key[1] for token in tokens if token.kind == "word"]
    assert "file" in words
    assert "png" in words


def test_digit_sign_and_strike_scope_stay_different_synthetic():
    assert compare_question("40", "42")["status"] == "different"
    assert compare_question("22", "20")["status"] == "different"
    assert compare_question("3,000", "300")["status"] == "different"
    assert compare_question("3,000", "3000")["status"] == "equivalent"
    assert compare_question("a+bx", "a-bx")["status"] == "different"
    assert (
        compare_question("[STRIKE]a+b[ENDSTRIKE]", "[STRIKE]a[ENDSTRIKE]+b")["status"]
        == "different"
    )
    assert compare_question("[STRIKE]2[ENDSTRIKE]", "2")["status"] == "different"


def test_order_of_a_sum_is_not_cancelled_synthetic():
    assert compare_question("1+8=9", "8+1=9")["status"] == "different"
