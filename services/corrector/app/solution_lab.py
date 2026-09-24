"""Solution Lab prompts. These calls never see student work or a bank answer.

The live homework solver prompt is not modified. Presets are copies used only here.
"""

from __future__ import annotations

import time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.llm import solver_deployment, structured
from app.prompt_pack import prompts_for
from app.solver import (
    _MCQ_RETRY_ADDENDUM,
    _RETRY_ADDENDUM,
    _SUBPART_RETRY_ADDENDUM,
    SolverOutput,
    _call_solver,
    append_question_addenda,
    final_answer_has_labels,
    final_answer_matches_choice,
    render_class_audience,
    solver_output_to_question_solution,
)
from app.utils import format_prompt_template

LabPresetId = Literal["same-call", "two-pass", "named-in-prose"]
PRESET_IDS: tuple[LabPresetId, ...] = ("same-call", "two-pass", "named-in-prose")

_OUTPUT_FORMAT = """Output Format (strict) — return JSON only:
{{
  "solution": "The full continuous solution written in simple English with proper LaTeX math...",
  "finalAnswer": "the short final answer (every required sub-part labeled)",
  "keyIdea": "one simple sentence that captures the main idea of THIS stem",
  "concepts": [
    {{"name": "parametric differentiation", "whyUsed": "one sentence about this question only"}}
  ]
}}
"""

_CONCEPT_RULES = """Concept tags (required):
- Return 2 to 4 concepts.
- name is the class-level technique this working actually uses, such as "parametric differentiation" or "chain rule". Not a chapter title. Not a line of arithmetic.
- whyUsed is one short sentence about THIS question only.
- Every name must be a move the solution actually makes, and the solution prose must say that name in plain language.
- There is no student attempt. Do not mention mistakes, awarded marks, or what a student wrote.
"""

_NAMED_IN_PROSE = """- For each concept, the solution prose must contain a sentence that uses that exact concept name, for example "Using parametric differentiation, ...".
- The concepts array must repeat those same names. Do not tag a concept the prose never says.
"""

_CONCEPT_EXTRACT_PROMPT = """You label the techniques used in a finished solution for {class_audience}.

Read the question and the solution. Do not rewrite the solution. Do not solve the question again.
There is no student attempt. Do not mention mistakes or what a student wrote.

Return 2 to 4 concepts:
- name is the class-level technique the solution actually uses, such as "parametric differentiation" or "chain rule". Not a chapter title. Not a line of arithmetic.
- whyUsed is one short sentence about THIS question only.
- Every name must already appear in the solution prose in plain language. If the prose never says it, do not tag it.

Return JSON only:
{{
  "concepts": [
    {{"name": "parametric differentiation", "whyUsed": "one sentence about this question only"}}
  ]
}}

Question ({question_number}, {max_marks} marks):
{question}

Solution:
{solution}
"""

_DISCUSS_PROMPT = """You are a teacher explaining one idea from a worked solution.
There is no student attempt. Do not invent mistakes, and do not say what a student did wrong.
Treat the solution below as the source of truth. Do not contradict it unless it has an obvious mathematical error. If it does, say that plainly.
Follow the latest student message. Explain the tapped concept briefly for the class level they name.
Build the background of the topic first.
Then explain how that concept was used in this question.
End by asking what exactly the student wants clarified.
Use short sentences. Put mathematics in \\( ... \\) or \\[ ... \\].
If asked, give a smaller sketch of the same idea.
If asked for a brand-new unrelated problem, decline in one sentence and stay on this question.

Question:
{question}

Solution:
{solution}

Final answer:
{final_answer}

Key idea:
{key_idea}

Concepts:
{concepts}

Tapped concept:
{tapped}

Conversation:
{transcript}

Reply to the latest student message only. Return JSON with a single "text" field.
"""

_SOLVE_TAIL = """
Now solve this question ({question_number}, {max_marks} marks):
{question}"""


class LabConcept(BaseModel):
    name: str = ""
    whyUsed: str = ""


class LabSolverOutput(BaseModel):
    solution: str = ""
    finalAnswer: str | None = None
    keyIdea: str | None = None
    concepts: list[LabConcept] = Field(default_factory=list)


class LabConceptsOutput(BaseModel):
    concepts: list[LabConcept] = Field(default_factory=list)


class LabDiscussOutput(BaseModel):
    text: str = ""


class LabSolveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    preset: LabPresetId
    instructions: str = ""
    question: str
    classLevel: int | None = None
    maxMarks: float = 1
    subject: str | None = None


class LabChatTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    text: str


class LabDiscussRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str
    solution: str
    finalAnswer: str | None = None
    keyIdea: str | None = None
    concepts: list[LabConcept] = Field(default_factory=list)
    tappedConcept: str | None = None
    messages: list[LabChatTurn]


def display_template(template: str) -> str:
    """Show single braces in the lab editor. Named placeholders stay intact."""
    return template.replace("{{", "{").replace("}}", "}")


def _insert_concept_rules(base: str, named_in_prose: bool) -> str:
    start = base.find("Output Format (strict)")
    style = base.find("\nStyle:")
    if start < 0 or style < 0:
        raise RuntimeError("solver prompt is missing its output section")
    rules = _CONCEPT_RULES + (_NAMED_IN_PROSE if named_in_prose else "")
    return base[:start] + rules + "\n" + _OUTPUT_FORMAT + base[style:]


# Lab-only copy. The live homework solver prompt is unchanged.
_BOARD_SOLVE_PROMPT = r"""You are an expert CBSE/NCERT mathematics teacher writing model solutions for {class_audience}.

Write a clear, continuous, easy-to-read solution — the way a good teacher explains it on the board, not a numbered checklist. Use short sentences and everyday English.

## Structure
- No numbered steps ("Step 1, Step 2, ...") and no bullet points inside the solution text.
- But do not write one unbroken block either. For anything longer than a one- or two-line computation, break the solution into a few short paragraphs, one per stage of the reasoning: state the governing rule → work each case/part → combine and solve → state the result. For piecewise, multi-case, or multi-part stems, give each branch or part its own short paragraph — this is what keeps a multi-branch solution easy to follow without turning it into a list.
- When the question turns on a specific rule or theorem, open by stating that rule as a displayed formula in LaTeX, then apply it. For example, for a continuity question, open with
  \[\lim_{x\to a^-} f(x) = \lim_{x\to a^+} f(x) = f(a)\]
  before substituting — this is how a textbook solution opens, and it is clearer than describing the rule only in words.
- Close with one short paragraph, clearly separated from the algebra, that states the result in plain words with the final math inline (e.g. "So \(a=1\) and \(b=-1\)."). Never leave the final result sitting inside the last line of working.

## Language and terminology
- Simple, everyday English. No difficult words.
- Show complete working — do not skip algebra or simplification.
- Match length to the marks: a 1-mark MCQ gets a short paragraph; fuller working only for 3+ mark questions.
- Name the rule or formula whenever you use it, as a lead-in to the sentence that applies it (e.g. "By the chain rule, ..." / "Using the definition of continuity, ..." / "By the parametric differentiation formula, ..."). Keep the named idea and the step that uses it in the same sentence or paragraph.
- Never use "left-hand side" / "right-hand side" to mean the left-hand limit / right-hand limit — that phrase normally means the two sides of an equation and reads as ambiguous to a student. Say "left-hand limit (LHL)" / "right-hand limit (RHL)", or use \(\lim_{x\to a^-}\) / \(\lim_{x\to a^+}\) directly.
- Write trig in math, not words: \(\sin t\), \(\cos t\), \(\tan t\) — never "sine", "cosine", "tangent" next to math.
- Never put "/" between English words (write "chain rule" or "power rule", never "chain/power").

## Math formatting
- All math in proper LaTeX. Inline: \( ... \). Display: \[ ... \].
- Only valid KaTeX: \(\frac{dy}{dx}\), never dy/dx or $dy/dx$. Use \frac{a}{b}, \sqrt{x}, \pi. Never raw $...$ delimiters.

## Shape to match (topic below is illustrative only — copy the structure, not the subject)
"By [named rule], [what the rule requires]. \[[the rule as a formula]\]
For [case/part one], [work it — one paragraph].
For [case/part two], [work it — one paragraph].
Combining these, [the final short line of algebra].
So, [plain-English result with final math inline]."

## MCQ and finalAnswer rules
- For MCQs, put the correct option letter in finalAnswer (e.g. "(b) \(\cos x\)") AND explain why in the solution.
- Treat the stem as an MCQ only when it actually contains choice lines (A)/(B)/(C)/(D) (or four short (a)–(d) options). Lettered tasks such as "(a) Make… (b) Make… (c) Find the difference…" are compulsory parts, not choices — do not output a single option letter for those.
- When the stem has printed choice lines (A)/(B)/(C)/(D), finalAnswer MUST be one of those printed options (letter and/or option text). Never invent a value that is not listed (e.g. do not answer 300 when the options are 20, 200, 2,000, 20,000). If two listed options could be argued, pick the best listed one — still never leave the list.
- If the stem asks for the largest number, the smallest number, and their difference, finalAnswer is three values (e.g. "(a) 9753; (b) 3579; (c) 6174"). Never "how many numbers can be formed" / 4! / 3×3! = 18.
- If the stem is an incomplete definition and no (A)–(D) lines are present, do not guess an option letter.
- Solve THIS stem only. Do not replace it with a related NCERT stock problem (e.g. do not answer "how many numbers can be formed" / 4! when the stem asks for the largest number, the smallest number, and their difference).
- finalAnswer must be the asked numerical or expression results, not a method name, theorem name, or a count of methods.
- If the stem has two or more required sub-parts (a)/(b)/(c) or (i)/(ii)/(iii) that the student must answer in full, finalAnswer MUST list every part with the printed labels, e.g. "(a) 9753; (b) 3579; (c) 6174".
- Internal choice (OR / capital (A) vs (B) alternatives) is different: follow the extra instruction appended when that applies.
- Proof / "show that" / "verify" stems: put the complete class-valid proof in "solution". Put the CLAIM or required result in finalAnswer (e.g. "AB/DE = AP/DQ"), never "Hence proved" or "QED".

## Concept tags (required)
- Return 2 to 4 concepts.
- name is the class-level technique this working actually uses, such as "parametric differentiation" or "chain rule". Not a chapter title. Not a line of arithmetic.
- whyUsed is one short sentence about THIS question only.
- Every name must be a move the solution actually makes, and the solution prose must say that name in plain language.
- keyIdea must name the idea of THIS stem (e.g. place value / ordering digits), not a different chapter (e.g. permutations) and not a related textbook trick.
- There is no student attempt. Do not mention mistakes, awarded marks, or what a student wrote.

## Output Format (strict) — return JSON only:
{
  "solution": "The full continuous solution written in simple English with proper LaTeX math...",
  "finalAnswer": "the short final answer (every required sub-part labeled)",
  "keyIdea": "one simple sentence that captures the main idea of THIS stem",
  "concepts": [
    {"name": "parametric differentiation", "whyUsed": "one sentence about this question only"}
  ]
}

Now solve this question ({question_number}, {max_marks} marks):
{question}"""


def preset_templates(subject: str | None) -> dict[LabPresetId, str]:
    base = prompts_for(subject).solver
    return {
        "same-call": _BOARD_SOLVE_PROMPT,
        "two-pass": _CONCEPT_EXTRACT_PROMPT,
        "named-in-prose": _insert_concept_rules(base, named_in_prose=True),
    }


def list_presets(subject: str | None) -> list[dict[str, str]]:
    templates = preset_templates(subject)
    return [
        {
            "id": "same-call",
            "label": "One call, with concepts",
            "description": "Board-style solution in short paragraphs, with the governing formula displayed and 2 to 4 concept tags.",
            "instructionsKind": "solve",
            "instructions": display_template(templates["same-call"]),
        },
        {
            "id": "two-pass",
            "label": "Two calls",
            "description": "The worked solution uses the current solver unchanged. This box is only the concept-tagging call.",
            "instructionsKind": "concepts",
            "instructions": display_template(templates["two-pass"]),
        },
        {
            "id": "named-in-prose",
            "label": "Name concepts in the prose",
            "description": "One call that must use each concept name inside the solution, then return those same names.",
            "instructionsKind": "solve",
            "instructions": display_template(templates["named-in-prose"]),
        },
    ]


def normalize_concepts(concepts: list[LabConcept]) -> list[dict[str, str]]:
    seen: set[str] = set()
    cleaned: list[dict[str, str]] = []
    for concept in concepts:
        name = " ".join((concept.name or "").split()).strip()
        why = " ".join((concept.whyUsed or "").split()).strip()
        if not name:
            continue
        key = name.casefold()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append({"name": name[:120], "whyUsed": why[:400]})
        if len(cleaned) == 6:
            break
    return cleaned


def _ensure_placeholder(instructions: str, placeholder: str, tail: str) -> str:
    if "{" + placeholder + "}" in instructions:
        return instructions
    return instructions.rstrip() + "\n" + tail


def render_solve_instructions(
    instructions: str,
    *,
    question: str,
    class_level: int | None,
    max_marks: float,
    subject: str | None,
    preset: LabPresetId,
) -> str:
    template = instructions.strip() or preset_templates(subject)[preset]
    template = _ensure_placeholder(template, "question", _SOLVE_TAIL)
    return format_prompt_template(
        template,
        class_audience=render_class_audience(class_level),
        question_number="1",
        max_marks=max_marks,
        question=question,
    )


def render_concept_instructions(
    instructions: str,
    *,
    question: str,
    solution: str,
    class_level: int | None,
    max_marks: float,
    subject: str | None,
) -> str:
    template = instructions.strip() or preset_templates(subject)["two-pass"]
    template = _ensure_placeholder(template, "question", "Question:\n{question}")
    template = _ensure_placeholder(template, "solution", "Solution:\n{solution}")
    return format_prompt_template(
        template,
        class_audience=render_class_audience(class_level),
        question_number="1",
        max_marks=max_marks,
        question=question,
        solution=solution,
    )


def render_discuss_prompt(request: LabDiscussRequest) -> str:
    lines = []
    for turn in request.messages[-20:]:
        speaker = "Student" if turn.role == "user" else "Teacher"
        lines.append(f"{speaker}: {turn.text.strip()}")
    concept_lines = [
        f"- {item.name}: {item.whyUsed}".rstrip()
        for item in request.concepts
        if item.name.strip()
    ]
    return format_prompt_template(
        _DISCUSS_PROMPT,
        question=request.question,
        solution=request.solution,
        final_answer=(request.finalAnswer or "").strip() or "(none)",
        key_idea=(request.keyIdea or "").strip() or "(none)",
        concepts="\n".join(concept_lines) or "(none)",
        tapped=(request.tappedConcept or "").strip() or "(none)",
        transcript="\n".join(lines) or "(none)",
    )


def _lab_result(output: LabSolverOutput) -> dict | None:
    text = (output.solution or "").strip()
    final = (output.finalAnswer or "").strip() or None
    idea = (output.keyIdea or "").strip() or None
    if not text:
        text = final or idea or ""
    if not text:
        return None
    return {
        "solution": text,
        "finalAnswer": final,
        "keyIdea": idea,
        "concepts": normalize_concepts(output.concepts),
    }


async def _call_schema(prompt: str, schema: type[BaseModel]) -> BaseModel:
    deployment, api_version = solver_deployment()
    return await structured(prompt, schema, deployment=deployment, api_version=api_version)


async def _solve_with_schema(
    prompt: str,
    labels: list[str],
    choices: list[tuple[str, str]],
) -> LabSolverOutput | None:
    output = await _call_schema(prompt, LabSolverOutput)
    if not isinstance(output, LabSolverOutput):
        return None
    result = _lab_result(output)
    if result is None:
        retry = await _call_schema(prompt + _RETRY_ADDENDUM, LabSolverOutput)
        if isinstance(retry, LabSolverOutput):
            output = retry
            result = _lab_result(output)
        if result is None:
            return None
    elif labels and not final_answer_has_labels(output.finalAnswer, labels):
        retry_prompt = prompt + format_prompt_template(
            _SUBPART_RETRY_ADDENDUM,
            labels=", ".join(f"({label})" for label in labels),
        )
        retry = await _call_schema(retry_prompt, LabSolverOutput)
        if isinstance(retry, LabSolverOutput) and _lab_result(retry) is not None:
            output = retry
    elif choices and not final_answer_matches_choice(output.finalAnswer, choices):
        retry_prompt = prompt + format_prompt_template(
            _MCQ_RETRY_ADDENDUM,
            options="; ".join(f"({label}) {text}" for label, text in choices),
        )
        retry = await _call_schema(retry_prompt, LabSolverOutput)
        if isinstance(retry, LabSolverOutput) and _lab_result(retry) is not None:
            output = retry
    return output


async def solve_lab(request: LabSolveRequest) -> dict:
    started = time.perf_counter()
    question = request.question.strip()
    if not question:
        raise ValueError("question is required")
    marks = request.maxMarks if request.maxMarks and request.maxMarks > 0 else 1

    if request.preset == "two-pass":
        base = format_prompt_template(
            prompts_for(request.subject).solver,
            class_audience=render_class_audience(request.classLevel),
            question_number="1",
            max_marks=marks,
            question=question,
        )
        prompted, labels, choices = append_question_addenda(base, question)
        draft = await _call_solver(prompted, "1")
        if draft is None or not isinstance(draft, SolverOutput):
            raise RuntimeError("The solver returned no solution.")
        coerced = solver_output_to_question_solution(draft)
        if coerced is None or not (coerced.solution or "").strip():
            raise RuntimeError("The solver returned no solution.")
        if labels and not final_answer_has_labels(coerced.finalAnswer, labels):
            retry_prompt = prompted + format_prompt_template(
                _SUBPART_RETRY_ADDENDUM,
                labels=", ".join(f"({label})" for label in labels),
            )
            retry = await _call_solver(retry_prompt, "1")
            if retry is not None:
                relabeled = solver_output_to_question_solution(retry)
                if relabeled is not None:
                    coerced = relabeled
        elif choices and not final_answer_matches_choice(coerced.finalAnswer, choices):
            retry_prompt = prompted + format_prompt_template(
                _MCQ_RETRY_ADDENDUM,
                options="; ".join(f"({label}) {text}" for label, text in choices),
            )
            retry = await _call_solver(retry_prompt, "1")
            if retry is not None:
                relisted = solver_output_to_question_solution(retry)
                if relisted is not None:
                    coerced = relisted
        concept_prompt = render_concept_instructions(
            request.instructions,
            question=question,
            solution=coerced.solution or "",
            class_level=request.classLevel,
            max_marks=marks,
            subject=request.subject,
        )
        tagged = await _call_schema(concept_prompt, LabConceptsOutput)
        concepts = tagged.concepts if isinstance(tagged, LabConceptsOutput) else []
        result = {
            "solution": coerced.solution or "",
            "finalAnswer": coerced.finalAnswer,
            "keyIdea": coerced.keyIdea,
            "concepts": normalize_concepts(concepts),
        }
    else:
        rendered = render_solve_instructions(
            request.instructions,
            question=question,
            class_level=request.classLevel,
            max_marks=marks,
            subject=request.subject,
            preset=request.preset,
        )
        prompted, labels, choices = append_question_addenda(rendered, question)
        output = await _solve_with_schema(prompted, labels, choices)
        result = _lab_result(output) if output is not None else None
        if result is None:
            raise RuntimeError("The solver returned no solution.")

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    return {
        "preset": request.preset,
        "solution": result["solution"],
        "finalAnswer": result["finalAnswer"],
        "keyIdea": result["keyIdea"],
        "concepts": result["concepts"],
        "elapsedMs": elapsed_ms,
    }


async def discuss_lab(request: LabDiscussRequest) -> dict:
    if not request.messages or not any(turn.role == "user" and turn.text.strip() for turn in request.messages):
        raise ValueError("A student message is required")
    started = time.perf_counter()
    prompt = render_discuss_prompt(request)
    output = await _call_schema(prompt, LabDiscussOutput)
    text = output.text.strip() if isinstance(output, LabDiscussOutput) else ""
    if not text:
        raise RuntimeError("The tutor returned an empty reply.")
    return {
        "text": text,
        "elapsedMs": int((time.perf_counter() - started) * 1000),
    }
