import asyncio
from unittest.mock import AsyncMock, patch

import pytest
from pydantic import ValidationError

from app.solution_lab import (
    LabConcept,
    LabConceptsOutput,
    LabDiscussOutput,
    LabDiscussRequest,
    LabSolveRequest,
    LabSolverOutput,
    list_presets,
    render_discuss_prompt,
    render_solve_instructions,
    solve_lab,
)
from app.solver import SolverOutput


def test_presets_keep_a_fixed_concept_shape():
    presets = {item["id"]: item for item in list_presets("math")}
    assert set(presets) == {"same-call", "two-pass", "named-in-prose"}
    assert '"concepts"' in presets["same-call"]["instructions"]
    assert "left-hand limit (LHL)" in presets["same-call"]["instructions"]
    assert r"\lim_{x\to a^-}" in presets["same-call"]["instructions"]
    rendered = render_solve_instructions(
        "",
        question="Find dy/dx.",
        class_level=12,
        max_marks=1,
        subject="math",
        preset="same-call",
    )
    assert "Class 12 (NCERT) students" in rendered
    assert "{class_audience}" not in rendered
    assert "Find dy/dx." in rendered
    assert r"\frac{dy}{dx}" in rendered
    assert "parametric differentiation" in presets["named-in-prose"]["instructions"]
    assert "exact concept name" in presets["named-in-prose"]["instructions"]
    assert "Do not rewrite the solution" in presets["two-pass"]["instructions"]
    assert presets["two-pass"]["instructionsKind"] == "concepts"


def test_rendered_solve_prompt_includes_the_question_and_not_a_bank_answer_slot():
    rendered = render_solve_instructions(
        "",
        question="Find \\(\\frac{dy}{dx}\\) for \\(x = \\sin t\\).",
        class_level=12,
        max_marks=3,
        subject="math",
        preset="same-call",
    )
    assert "sin t" in rendered
    assert "Class 12" in rendered
    assert "3" in rendered
    assert "student attempt" in rendered.lower() or "no student" in rendered.lower()
    assert "bank answer" not in rendered.lower()


def test_solve_request_rejects_student_work():
    with pytest.raises(ValidationError):
        LabSolveRequest.model_validate(
            {
                "preset": "same-call",
                "question": "Find dy/dx.",
                "studentWork": "I used the chain rule.",
            }
        )


def test_discuss_prompt_has_no_student_attempt():
    prompt = render_discuss_prompt(
        LabDiscussRequest(
            question="Find dy/dx for x = sin t.",
            solution="Using parametric differentiation, dy/dx = cos t.",
            finalAnswer="\\(\\cos t\\)",
            keyIdea="Differentiate with respect to the parameter.",
            concepts=[LabConcept(name="parametric differentiation", whyUsed="x and y are given in t.")],
            tappedConcept="parametric differentiation",
            messages=[{"role": "user", "text": "In the context of this question, explain parametric differentiation."}],
        )
    )
    assert "There is no student attempt." in prompt
    assert "Build the background of the topic first." in prompt
    assert "what exactly the student wants clarified" in prompt
    assert "parametric differentiation" in prompt
    assert "studentWork" not in prompt
    assert "I used the chain rule" not in prompt


def test_solve_lab_same_call_returns_concepts():
    output = LabSolverOutput(
        solution="Using parametric differentiation, dy/dx = cos t.",
        finalAnswer="\\(\\cos t\\)",
        keyIdea="Differentiate x and y with respect to t.",
        concepts=[LabConcept(name="parametric differentiation", whyUsed="Both x and y depend on t.")],
    )
    with patch("app.solution_lab.structured", new_callable=AsyncMock, return_value=output):
        result = asyncio.run(
            solve_lab(
                LabSolveRequest(
                    preset="same-call",
                    instructions="",
                    question="Find dy/dx if x = sin t and y = cos t.",
                    classLevel=12,
                    maxMarks=3,
                    subject="math",
                )
            )
        )
    assert result["concepts"][0]["name"] == "parametric differentiation"
    assert "parametric differentiation" in result["solution"]
    assert "elapsedMs" in result


def test_solve_lab_two_pass_keeps_solver_text_and_tags_separately():
    draft = SolverOutput(
        solution="Using the chain rule, the derivative is 2x.",
        finalAnswer="\\(2x\\)",
        keyIdea="Differentiate the outside function.",
    )
    tags = LabConceptsOutput(
        concepts=[LabConcept(name="chain rule", whyUsed="The expression is a composite function.")]
    )
    with (
        patch("app.solution_lab._call_solver", new_callable=AsyncMock, return_value=draft),
        patch("app.solution_lab.structured", new_callable=AsyncMock, return_value=tags),
    ):
        result = asyncio.run(
            solve_lab(
                LabSolveRequest(
                    preset="two-pass",
                    instructions="",
                    question="Differentiate (x^2).",
                    classLevel=11,
                    maxMarks=2,
                    subject="math",
                )
            )
        )
    assert result["solution"].startswith("Using the chain rule")
    assert result["concepts"][0]["name"] == "chain rule"


def test_discuss_lab_returns_text():
    from app.solution_lab import discuss_lab

    with patch(
        "app.solution_lab.structured",
        new_callable=AsyncMock,
        return_value=LabDiscussOutput(text="Parametric differentiation uses t as the parameter."),
    ):
        result = asyncio.run(
            discuss_lab(
                LabDiscussRequest(
                    question="Find dy/dx.",
                    solution="Using parametric differentiation, dy/dx = cos t.",
                    concepts=[LabConcept(name="parametric differentiation", whyUsed="x and y use t.")],
                    tappedConcept="parametric differentiation",
                    messages=[{"role": "user", "text": "Explain parametric differentiation."}],
                )
            )
        )
    assert "parameter" in result["text"]
