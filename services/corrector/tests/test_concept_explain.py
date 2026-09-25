"""Concept explanation prompt for a stored model solution."""

from app.concept_explain import ConceptChatTurn, ConceptExplainRequest, render_concept_explain_prompt


def test_first_explanation_uses_the_class_level_opener():
    prompt = render_concept_explain_prompt(
        ConceptExplainRequest(
            question="Find dy/dx if y = sin(x^2).",
            solution="By the chain rule, dy/dx = cos(x^2) * 2x.",
            concept="chain rule",
            whyUsed="The outside function is sine of an inside function.",
            classLevel=12,
        )
    )
    assert "Explain the concept chain rule in brief according to the class level Class 12 (NCERT) students." in prompt
    assert "Build the background of the topic first" in prompt
    assert "Find dy/dx if y = sin(x^2)." in prompt
    assert "By the chain rule" in prompt
    assert "The outside function is sine" in prompt
    assert "{concept}" not in prompt
    assert "{class_audience}" not in prompt


def test_follow_up_stays_on_the_latest_student_message():
    prompt = render_concept_explain_prompt(
        ConceptExplainRequest(
            question="Find dy/dx.",
            solution="By the chain rule.",
            concept="chain rule",
            classLevel=11,
            messages=[
                ConceptChatTurn(role="assistant", text="The chain rule differentiates a function of a function."),
                ConceptChatTurn(role="user", text="Why multiply by 2x?"),
            ],
        )
    )
    assert "Stay on this concept and this question." in prompt
    assert "Student: Why multiply by 2x?" in prompt
    assert "Explain the concept chain rule in brief" not in prompt


def test_doubt_answers_only_the_latest_message_and_hides_markers():
    from app.concept_explain import QuestionDoubtRequest, render_question_doubt_prompt

    prompt = render_question_doubt_prompt(
        QuestionDoubtRequest(
            question="Find sin inverse of -600 degrees.",
            solution="Use the principal value. [[c0]] Then reduce the angle. [[c1]]",
            studentWork="I wrote sin(-600).",
            extractedAnswer="-600",
            classLevel=12,
            messages=[ConceptChatTurn(role="user", text="Why is my angle still -600?")],
        )
    )
    assert "Answer only the latest student message." in prompt
    assert "Do not volunteer a critique." in prompt
    assert "Student: Why is my angle still -600?" in prompt
    assert "[[c0]]" not in prompt
    assert "I wrote sin(-600)." in prompt
