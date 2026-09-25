"""Explain one concept from a stored model solution. No student attempt is accepted."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.concept_anchors import strip_concept_markers
from app.llm import solver_deployment, structured
from app.solver import render_class_audience
from app.utils import format_prompt_template

_EXPLAIN_PROMPT = """Explain the concept {concept} in brief according to the class level {class_audience}. Build the background of the topic first and then explain how it was used in the question. After this ask what exactly the student wants a clarification in.

Use short sentences. Put mathematics in \\( ... \\) or \\[ ... \\].
Treat the solution below as the source of truth. Do not contradict it unless it has an obvious mathematical error. If it does, say that plainly.
Do not invent mistakes or say what a student did wrong.

Question:
{question}

Solution:
{solution}

Final answer:
{final_answer}

Key idea:
{key_idea}

Why this concept was used:
{why_used}

Return JSON with a single "text" field.
"""

_FOLLOWUP_PROMPT = """You are explaining the concept {concept} to {class_audience}.
Stay on this concept and this question. Answer the latest student message.
Use short sentences. Put mathematics in \\( ... \\) or \\[ ... \\].
Treat the solution as the source of truth. Do not contradict it unless it has an obvious mathematical error.
If asked for a brand-new unrelated problem, decline in one sentence and stay on this question.

Question:
{question}

Solution:
{solution}

Why this concept was used:
{why_used}

Conversation:
{transcript}

Reply to the latest student message only. Return JSON with a single "text" field.
"""


class ConceptChatTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    text: str


class ConceptExplainRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str
    solution: str
    finalAnswer: str | None = None
    keyIdea: str | None = None
    concept: str
    whyUsed: str = ""
    classLevel: int | None = None
    messages: list[ConceptChatTurn] = Field(default_factory=list)


class ConceptExplainOutput(BaseModel):
    text: str = ""


def render_concept_explain_prompt(request: ConceptExplainRequest) -> str:
    audience = render_class_audience(request.classLevel)
    shared = {
        "concept": request.concept.strip(),
        "class_audience": audience,
        "question": request.question.strip(),
        "solution": request.solution.strip(),
        "final_answer": (request.finalAnswer or "").strip() or "(none)",
        "key_idea": (request.keyIdea or "").strip() or "(none)",
        "why_used": (request.whyUsed or "").strip() or "(none)",
    }
    turns = [turn for turn in request.messages if turn.text.strip()]
    if not turns:
        return format_prompt_template(_EXPLAIN_PROMPT, **shared)
    lines = []
    for turn in turns[-20:]:
        speaker = "Student" if turn.role == "user" else "Tutor"
        lines.append(f"{speaker}: {turn.text.strip()}")
    return format_prompt_template(
        _FOLLOWUP_PROMPT,
        transcript="\n".join(lines),
        **shared,
    )


_DOUBT_PROMPT = """You are a tutor for {class_audience} answering one doubt about this question.
Answer only the latest student message. Use short sentences. Put mathematics in \\( ... \\) or \\[ ... \\].
Treat the solution as the source of truth. Do not contradict it unless it has an obvious mathematical error.
Discuss a mistake in the student's work only when they ask about what they did. Do not volunteer a critique.
If asked for a brand-new unrelated problem, decline in one sentence and stay on this question.

Question:
{question}

Solution:
{solution}

Final answer:
{final_answer}

Key idea:
{key_idea}

Student's written work for this question:
{student_work}

Extracted answer:
{extracted_answer}

Conversation:
{transcript}

Reply to the latest student message only. Return JSON with a single "text" field.
"""


class QuestionDoubtRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str
    solution: str
    finalAnswer: str | None = None
    keyIdea: str | None = None
    studentWork: str = ""
    extractedAnswer: str = ""
    classLevel: int | None = None
    messages: list[ConceptChatTurn] = Field(default_factory=list)


def render_question_doubt_prompt(request: QuestionDoubtRequest) -> str:
    turns = [turn for turn in request.messages if turn.text.strip()]
    lines = []
    for turn in turns[-20:]:
        speaker = "Student" if turn.role == "user" else "Tutor"
        lines.append(f"{speaker}: {turn.text.strip()}")
    return format_prompt_template(
        _DOUBT_PROMPT,
        class_audience=render_class_audience(request.classLevel),
        question=request.question.strip(),
        solution=strip_concept_markers(request.solution),
        final_answer=(request.finalAnswer or "").strip() or "(none)",
        key_idea=(request.keyIdea or "").strip() or "(none)",
        student_work=(request.studentWork or "").strip() or "(none captured)",
        extracted_answer=(request.extractedAnswer or "").strip() or "(none captured)",
        transcript="\n".join(lines) or "(none)",
    )


async def explain_concept(request: ConceptExplainRequest) -> dict:
    if not request.concept.strip():
        raise ValueError("concept is required")
    if not request.question.strip() or not request.solution.strip():
        raise ValueError("question and solution are required")
    request = request.model_copy(update={"solution": strip_concept_markers(request.solution)})
    prompt = render_concept_explain_prompt(request)
    deployment, api_version = solver_deployment()
    output = await structured(
        prompt,
        ConceptExplainOutput,
        deployment=deployment,
        api_version=api_version,
    )
    text = output.text.strip() if isinstance(output, ConceptExplainOutput) else ""
    if not text:
        raise RuntimeError("The explanation was empty.")
    return {"text": text}


async def answer_question_doubt(request: QuestionDoubtRequest) -> dict:
    if not request.question.strip() or not request.solution.strip():
        raise ValueError("question and solution are required")
    if not any(turn.role == "user" and turn.text.strip() for turn in request.messages):
        raise ValueError("a student doubt is required")
    prompt = render_question_doubt_prompt(request)
    deployment, api_version = solver_deployment()
    output = await structured(
        prompt,
        ConceptExplainOutput,
        deployment=deployment,
        api_version=api_version,
    )
    text = output.text.strip() if isinstance(output, ConceptExplainOutput) else ""
    if not text:
        raise RuntimeError("The reply was empty.")
    return {"text": text}
