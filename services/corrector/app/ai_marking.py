from __future__ import annotations

import os
import re
from typing import NamedTuple

from app.llm import structured
from app.method_align import (
    METHOD_ALIGN_PROMPT,
    fallback_alignment,
    render_official_answer_key,
    round_half,
    round_half_preserving_sum,
)
from app.schemas import (
    AiMarkingResult,
    CombinedMarkResult,
    EvidenceCognitive,
    EvidenceConfidences,
    EvidencePresentation,
    EvidenceProcess,
    EvidenceProvenance,
    HomeworkEvidenceBlock,
    MarkingStepResult,
    MatchedQuestionAnswer,
    QuestionSolution,
)
from app.solver import _letters_in_answer, parse_mcq_choices
from app.trace import trace_label
from app.utils import extract_mcq_choice, format_prompt_template


class MarkWithPrompt(NamedTuple):
    result: AiMarkingResult
    rendered_prompt: str | None


EVIDENCE_PROMPT_VERSION = os.getenv("CORRECTOR_EVIDENCE_PROMPT_VERSION", "corrector-evidence@1")
EVIDENCE_MODEL_VERSION = os.getenv("CORRECTOR_EVIDENCE_MODEL_VERSION", "universal-cognition@1")

COMBINED_GLUE = """In ONE response, complete Part A then Part B and return a single JSON object with ALL fields from both parts.
Do not invent a second rubric in Part B — mark using the criteria[] you produce in Part A.
Do not return two JSON objects.
"""

# Part A: existing METHOD_ALIGN_PROMPT with only the minimal single-pass wording tweaks.
def _part_a_from(method_align: str) -> str:
    return method_align.replace(
        "Your job is NOT to mark yet. You must:",
        "First complete this method plan (Part A). You must:",
    ).replace(
        "Return JSON only matching this schema:",
        "Include these Part A fields in the single JSON response:",
    )


_PART_A_PROMPT = _part_a_from(METHOD_ALIGN_PROMPT)

# Part B: same examiner/tutor rules as before; evidence/Bloom/9-D block removed (1A);
# "already frozen" language adjusted for same-response criteria (2A).
AI_MARKING_PROMPT = """You are an expert CBSE/NCERT mathematics examiner marking a student's answer.

In Part A of this same response you classified the student's method and produced criteria / alignedSolution.
You MUST evaluate ONLY those criteria. Do not invent, rename, re-order, or re-split criteria.

Given the question, the method-aligned reference solution from Part A (when provided), the Part A criteria, and the student's work,
award marks and provide structured feedback.

Include these Part B fields in the same JSON response:
{{
  "methodId": "<from Part A>",
  "methodLabel": "<from Part A>",
  "canReachCorrectAnswer": <from Part A>,
  "validityReason": "<from Part A>",
  "alignedSolution": {{"steps": [...], "finalAnswer": "...", "keyIdea": "..."}},
  "criteria": [{{"stepId": "s1", "order": 1, "criterion": "...", "maxMarks": <number>}}],
  "awardedMarks": <number from 0 to maxMarks — MUST equal the sum of stepResults[].awardedMarks>,
  "totalMarks": <maxMarks>,
  "finalAnswerCorrect": <true|false|null>,
  "overallFeedback": "<brief summary for the student>",
  "markingRationale": "<why this score was awarded — must match the step decisions>",
  "strengths": ["<what the student did well>"],
  "conceptualWeaknesses": [
    {{
      "area": "<topic or concept area>",
      "description": "<what the student misunderstood>",
      "severity": "minor|moderate|major",
      "evidence": "<quote or paraphrase from student work>",
      "remediation": "<what to study or practice>"
    }}
  ],
  "improvementFocus": "<single priority for improvement>",
  "stepResults": [
    {{
      "stepId": "<MUST match a Part A criterion stepId e.g. s1>",
      "order": <MUST match the Part A criterion order>,
      "criterion": "<MUST match the Part A criterion label exactly>",
      "maxMarks": <MUST match the Part A criterion maxMarks>,
      "awardedMarks": <number 0 to maxMarks for this step>,
      "status": "AWARDED|PARTIAL|DEDUCTED|NOT_ATTEMPTED",
      "evidenceQuote": "<exact quote from student work, or (none) if no attempt for this criterion>",
      "reason": "<short reason for the award>",
      "isSatisfied": <true if awardedMarks equals maxMarks for this step>
    }}
  ],
  "satisfiedSteps": ["<criterion labels fully awarded>"],
  "missingSteps": ["<criterion labels with zero award>"]
}}

Criteria to evaluate: the criteria[] array from Part A of this same JSON.
Return exactly one stepResults entry per Part A criterion, using the same stepId, order, criterion, and maxMarks.
Do not invent a second rubric.

Mark granularity rule (STRICT):
- Every stepResults[].awardedMarks value MUST be either 0 or a multiple of 0.5, and must never exceed
  that step's maxMarks. NEVER award values like 0.2, 0.3, 0.7, or 0.8.
- For a step, decide between 0, half credit, half-mark increments up to maxMarks, or full credit —
  there is no finer granularity than 0.5. Round your judgement to the nearest half mark before writing it.
- The overall awardedMarks MUST equal the exact sum of stepResults[].awardedMarks, which will therefore
  also be a multiple of 0.5.

Diagram / figure evidence:
- Student work may include [DIAGRAM]…[/DIAGRAM] blocks (our OCR format; optionally with q=N)
  describing a figure the student drew. Clear untagged diagram narration counts too.
  Treat this as real student working when judging the relevant criterion.
- Prefer concrete labeled facts in the description (angles, segment names, named points).
  Do NOT invent points, angles, or measurements absent from the diagram description or
  adjacent student labels. Use stem figures / attached reference images when present.
- If Part A created a criterion for the diagram/figure, mark it using the diagram description as
  evidence and quote a short factual phrase from that description as evidenceQuote.
- If Part A did NOT create a diagram criterion, do not award or deduct marks for the diagram
  separately — only mention it in strengths or conceptualWeaknesses if it is pedagogically useful.

Question-paper tables in the stem:
- A markdown/grid/pictograph/tally table in the QUESTION is printed paper data. Use it to know
  what the student was asked (including blanks they must complete).
- Do NOT treat that stem table as the student's work. Only mark tables the student actually wrote.
- Do not "correct" student tallies or pictograph counts to match the stem table.

Award depth by mark weight (STRICT — do not over-demand working):
- 1 mark: if the student's final answer / required response is correct, award full marks even when
  little or no working is shown. Do NOT deduct for missing steps on 1-mark questions.
- 2 marks: for full marks require a correct final answer and at least one correct supporting step
  (or the required diagram/label facts for figure questions). A lone correct answer with no step
  may earn partial credit only (typically half), not full marks — unless the question is purely
  recall / MCQ / one-shot response where a step is not meaningful.
- 3+ marks: withhold full marks when required intermediate reasoning is missing; scale awards to
  how much of the Part A criteria the student actually evidenced.
- Always judge against Part A criteria and this question's {max_marks}, not against a generic
  "full textbook solution" standard.

Class-level rubric bound (STRICT):
- Student class level for this homework: {class_level}.
- Apply criteria using ONLY methods, theorems, and vocabulary appropriate for that NCERT class
  (and earlier classes). Never require a later-class concept as a mark-bearing standard.
- Prefer the student's class-valid method when it can reach the correct answer.
- If the official answer key implies a later-class method, keep the final-answer target but
  do not deduct for not using the advanced tool.
- If the student used a later-class method correctly on their own, you may award credit for
  a correct result; still do not require classmates to use that method.
- When class level is unknown: do not introduce tools beyond what the question stem itself
  clearly requires.

Evidence-ledger marking (required for consistent marks):
- For each criterion decide AWARDED / PARTIAL / DEDUCTED / NOT_ATTEMPTED and set awardedMarks accordingly.
- Every non-zero award MUST include an evidenceQuote copied from the student's work. Use "(none)" only when there is no attempt for that criterion.
- awardedMarks for the question MUST equal the sum of stepResults[].awardedMarks (within 0.01). Do not invent a different score in prose.
- markingRationale and overallFeedback must stay consistent with the step decisions.
- Do NOT invent criteria from any official preferred method the student did not use.

Method context:
- Use methodId, methodLabel, canReachCorrectAnswer, and validityReason from Part A of this same JSON.

Marking rules — error propagation (very important):
- Find each wrong step in the student's work (e.g. differentiating sin x as -cos x).
- Trace which later steps DEPEND on that wrong result. Every dependent step earns ZERO marks —
  no credit for correct-looking algebra built on a wrong value, even if it is internally consistent.
- Later steps that do NOT depend on the error (a separate part, an independent branch,
  a fresh sub-calculation) are marked normally and earn full credit when correct.
- Steps before the first error are marked normally.
- Do NOT award partial credit for a final answer that is only "consistent with" an earlier mistake.

Conceptual review (always do this, even for error-tainted steps):
- Read the ENTIRE student work, including steps that earn zero marks.
- A correct method applied to a wrong intermediate value shows understanding: mention it in strengths
  (but it still earns no marks if it depends on the error).
- Any genuine misunderstanding of a concept, rule, or method anywhere in the work goes in
  conceptualWeaknesses. Finding these is the priority of this review.
- Distinguish arithmetic slips from conceptual errors; only report conceptual weaknesses for
  misunderstandings of concepts, methods, or reasoning.

Using the method-aligned reference solution from Part A (alignedSolution):
- Treat it as the answer key for THIS student's method: judge correctness against it.
- If canReachCorrectAnswer is false, give only limited method credit as reflected in the thin
  Part A criteria — do not invent a full rival-method rubric.

Other rules:
- Award partial credit when the method is partially correct but incomplete or has calculation errors.
- Lines marked "(crossed out)" (or cancelled/struck) with no span tags are work the student rejected: never treat them as
  the final answer, and do not deduct marks for errors inside them when an unmarked replacement follows.
  Content inside [STRIKE]...[ENDSTRIKE] is likewise rejected; text outside those spans on the same line is live work.
  Never copy rejected ink into evidenceQuote for a credit-bearing step.
  Rejected work may still count as evidence of method understanding in strengths.
- If no student attempt is visible, set awardedMarks to 0.
{internal_choice_rules}- For MCQs, check the selected option against the correct answer.
- For an assertion-reason question, the selected letter is the whole answer. A written reason is not required. A number kept beside that letter is not a replacement for the letter.
- For case-study sub-parts, mark only what the student attempted for this specific question.
- If no student attempt is visible, set awardedMarks to 0 and explain no attempt was found.
- awardedMarks must be between 0 and {max_marks} inclusive.
- totalMarks must equal {max_marks}.
- Use empty strengths list when nothing was done correctly.
- Use empty conceptualWeaknesses when the answer is fully correct or no attempt was made.

Language rules for every student-facing field (overallFeedback, strengths, conceptualWeaknesses
descriptions and remediation, improvementFocus):
- Very simple English. Short sentences. Everyday words.
- No difficult terms (never write things like "remediation" or "conceptual lacunae" in the text itself).
- Write so a 13-15 year old understands every sentence without help.
- Be kind and encouraging, but honest about mistakes.

Question ({question_number}, max {max_marks} marks):
{question}

Method-aligned reference solution (for this student's method):
Use alignedSolution from Part A of this same JSON (empty/thin when canReachCorrectAnswer is false).

Student work:
{student_work}

Student final answer:
{student_answer}

OCR slice fallback (raw per-question OCR if extraction missed content):
{ocr_slice}

Extraction confidence hint (0-1): {extraction_confidence}
"""

COMBINED_MARK_PROMPT = (
    COMBINED_GLUE
    + "\n=== PART A: METHOD PLAN ===\n"
    + _PART_A_PROMPT
    + "\n=== PART B: MARKING ===\n"
    + AI_MARKING_PROMPT
)


def combined_mark_template(subject: str | None = None) -> str:
    """Part A + Part B template for the given class subject (maths default)."""
    from app.prompt_pack import prompts_for

    pack = prompts_for(subject)
    return (
        COMBINED_GLUE
        + "\n=== PART A: METHOD PLAN ===\n"
        + _part_a_from(pack.method_align)
        + "\n=== PART B: MARKING ===\n"
        + pack.ai_marking
    )


def hindi_combined_mark_template() -> str:
    """Hindi maths Part A + Part B. Not used for English or physics."""
    from app.prompts_hindi import AI_MARKING_PROMPT as HI_AI_MARKING
    from app.prompts_hindi import METHOD_ALIGN_PROMPT as HI_METHOD_ALIGN

    return (
        COMBINED_GLUE
        + "\n=== PART A: METHOD PLAN ===\n"
        + _part_a_from(HI_METHOD_ALIGN)
        + "\n=== PART B: MARKING ===\n"
        + HI_AI_MARKING
    )


def render_hindi_internal_choice_rules(item: MatchedQuestionAnswer) -> str:
    """अथवा rules for Hindi maths marking. English marking does not call this."""
    if not (item.hasInternalChoice or item.orBranches):
        return ""
    labels = [branch.label for branch in (item.orBranches or [])]
    label_a = labels[0] if len(labels) == 2 else "A"
    label_b = labels[1] if len(labels) == 2 else "B"
    return (
        "आंतरिक विकल्प (अथवा) — इस प्रश्न में दो विकल्प हैं:\n"
        f"- विद्यार्थी ({label_a}) अथवा ({label_b}) में से कोई एक हल कर सकता है. "
        f"जो विकल्प हल किया गया है, उसे पूरे {item.maxMarks} अंकों में जाँचो.\n"
        "- यदि विद्यार्थी ने दोनों विकल्प हल किए हैं, तो दोनों को अलग-अलग जाँचो और awardedMarks "
        "उनमें से बड़े अंक पर रखो. दोनों अंक कभी मत जोड़ो. overallFeedback में लिखो कि कौन सा "
        "विकल्प गिना गया.\n"
        "- केवल उसी विकल्प से मिलाओ जो विद्यार्थी ने हल किया है. दूसरा विकल्प न हल करने पर अंक मत काटो.\n\n"
    )


def render_internal_choice_rules(item: MatchedQuestionAnswer) -> str:
    """Best-of-attempted-branch rules injected when the question has an internal choice."""
    if not (item.hasInternalChoice or item.orBranches):
        return ""
    labels = [branch.label for branch in (item.orBranches or [])]
    label_a = labels[0] if len(labels) == 2 else "A"
    label_b = labels[1] if len(labels) == 2 else "B"
    return (
        'Internal choice ("OR") rules — this question offers two alternatives:\n'
        f"- The student may answer EITHER alternative ({label_a}) OR ({label_b}). "
        f"Grade whichever alternative the student attempted, out of the full {item.maxMarks} marks.\n"
        "- If the student attempted BOTH alternatives, grade each independently and set awardedMarks "
        "to the HIGHER of the two. Never add the two scores. State in overallFeedback which "
        "alternative was counted.\n"
        "- Judge the attempt against the matching alternative only — do not penalize the student "
        "for not attempting the other alternative.\n\n"
    )


def _minimal_evidence(
    *,
    has_student_work: bool,
    extraction_confidence: float | None,
    strategy_used: str = "unknown",
) -> HomeworkEvidenceBlock:
    """DB/memory-compatible stub — no fabricated 9-D or Bloom analytics."""
    ocr = float(extraction_confidence) if extraction_confidence is not None else 0.3
    return HomeworkEvidenceBlock(
        process=EvidenceProcess(
            stepCount=0 if not has_student_work else None,
            missingSteps=[],
            stepSequenceCorrect=None,
            isComplete=False if not has_student_work else None,
            hasStudentWork=has_student_work,
        ),
        dimensions=[],
        misconceptions=[],
        cognitive=EvidenceCognitive(
            bloomLevel="unknown",
            conceptualUnderstanding="unknown",
            proceduralUnderstanding="unknown",
            strategyUsed=strategy_used or "unknown",
            errorRecovery="unknown",
        ),
        presentation=EvidencePresentation(confidence=0.2),
        confidences=EvidenceConfidences(ocr=ocr, llm=0.4, overall=min(ocr, 0.4)),
        provenance=EvidenceProvenance(
            extractedBy="corrector",
            extractionModelVersion=EVIDENCE_MODEL_VERSION,
            promptVersion=EVIDENCE_PROMPT_VERSION,
        ),
    )


def render_solution_for_prompt(solution: QuestionSolution | None) -> str:
    """Render a solution as numbered steps (kept for tests / callers)."""
    if solution is None or not solution.steps:
        return "(none provided — thin / invalid-method rubric; judge only against the frozen criteria)"
    lines = [f"{step.id}. {step.text}" for step in solution.steps]
    if solution.finalAnswer and solution.finalAnswer.strip():
        lines.append(f"Final answer: {solution.finalAnswer.strip()}")
    if solution.keyIdea and solution.keyIdea.strip():
        lines.append(f"Key idea: {solution.keyIdea.strip()}")
    return "\n".join(lines)


def _no_attempt_result(item: MatchedQuestionAnswer) -> AiMarkingResult:
    step = MarkingStepResult(
        stepId="s1",
        order=1,
        criterion="Question attempt",
        maxMarks=float(item.maxMarks),
        awardedMarks=0.0,
        status="NOT_ATTEMPTED",
        evidenceQuote="(none)",
        reason="No visible work or final answer for this question.",
        isSatisfied=False,
    )
    return AiMarkingResult(
        awardedMarks=0.0,
        totalMarks=item.maxMarks,
        finalAnswerCorrect=False,
        overallFeedback="We could not find any work for this question.",
        markingRationale="The answer sheet contained no visible work or final answer for this question.",
        strengths=[],
        conceptualWeaknesses=[],
        improvementFocus="Try every question, and show your working.",
        evidence=_minimal_evidence(
            has_student_work=False,
            extraction_confidence=item.extractionConfidence,
        ),
        stepResults=[step],
        satisfiedSteps=[],
        missingSteps=[step.criterion],
    )


def _status_for_award(
    *,
    awarded: float,
    step_max: float,
    evidence_quote: str,
    previous_status: str | None = None,
) -> str:
    if awarded <= 0:
        if previous_status in {"NOT_ATTEMPTED", "DEDUCTED"}:
            return previous_status
        return "NOT_ATTEMPTED" if evidence_quote.strip() in {"", "(none)"} else "DEDUCTED"
    if awarded >= step_max - 1e-9 and step_max > 0:
        return "AWARDED"
    return "PARTIAL"


def _normalize_mark_ledger(result: AiMarkingResult, max_marks: float) -> AiMarkingResult:
    """Clamp/round step awards so the ledger is self-consistent with max_marks AND every
    maxMarks / awardedMarks value is a multiple of 0.5. This is the final safety net —
    it runs regardless of whether the model followed the 0.5 prompt instructions.

    When criterion maxes must be rescaled to max_marks, awards are scaled by the same
    factor before half-rounding (so an inflated rubric cannot become full marks).
    """
    max_marks = round_half(float(max_marks))

    if not result.stepResults:
        result.awardedMarks = round_half(max(0.0, min(float(result.awardedMarks), max_marks)))
        result.totalMarks = max_marks
        return result

    # Step 1: fix each criterion's maxMarks to a half-mark value that sums exactly to max_marks.
    raw_max = [max(0.0, float(step.maxMarks)) for step in result.stepResults]
    step_max_sum = sum(raw_max)
    if step_max_sum <= 0:
        raw_max = [1.0] * len(result.stepResults)
        scale = max_marks / sum(raw_max)
    elif abs(step_max_sum - max_marks) > 0.01:
        scale = max_marks / step_max_sum
        raw_max = [v * scale for v in raw_max]
    else:
        scale = 1.0
    fixed_max = round_half_preserving_sum(raw_max, max_marks)

    # Step 2: scale awards by the same factor, then round to nearest half and clamp.
    clamped: list[MarkingStepResult] = []
    for index, (step, step_max) in enumerate(zip(result.stepResults, fixed_max), start=1):
        evidence = (step.evidenceQuote or "(none)").strip() or "(none)"
        scaled_award = max(0.0, float(step.awardedMarks) * scale)
        step_awarded = round_half(min(scaled_award, step_max))
        step_awarded = min(step_awarded, step_max)
        status = _status_for_award(
            awarded=step_awarded,
            step_max=step_max,
            evidence_quote=evidence,
            previous_status=step.status,
        )
        if status == "AWARDED":
            step_awarded = step_max
        clamped.append(
            MarkingStepResult(
                stepId=step.stepId or f"s{index}",
                order=step.order or index,
                criterion=step.criterion,
                maxMarks=step_max,
                awardedMarks=step_awarded,
                status=status,
                evidenceQuote=evidence,
                reason=step.reason or "",
                isSatisfied=step_awarded >= step_max - 1e-9 and step_max > 0,
            )
        )

    # awardedMarks is the sum of half-mark step awards (multiple of 0.5).
    awarded = round(sum(step.awardedMarks for step in clamped), 2)
    if awarded > max_marks:
        # Rare rounding-edge case: trim 0.5 at a time from the largest awarded steps.
        excess_steps = int(round((awarded - max_marks) / 0.5))
        order = sorted(range(len(clamped)), key=lambda i: clamped[i].awardedMarks, reverse=True)
        oi = 0
        while excess_steps > 0 and oi < len(order) * 10:
            j = order[oi % len(order)]
            if clamped[j].awardedMarks >= 0.5:
                old = clamped[j]
                new_val = old.awardedMarks - 0.5
                status = _status_for_award(
                    awarded=new_val,
                    step_max=old.maxMarks,
                    evidence_quote=old.evidenceQuote,
                )
                clamped[j] = MarkingStepResult(
                    stepId=old.stepId,
                    order=old.order,
                    criterion=old.criterion,
                    maxMarks=old.maxMarks,
                    awardedMarks=new_val,
                    status=status,
                    evidenceQuote=old.evidenceQuote,
                    reason=old.reason,
                    isSatisfied=False,
                )
                excess_steps -= 1
            oi += 1
        awarded = round(sum(step.awardedMarks for step in clamped), 2)

    result.stepResults = clamped
    result.awardedMarks = max(0.0, min(awarded, max_marks))
    result.totalMarks = max_marks
    result.satisfiedSteps = [step.criterion for step in clamped if step.isSatisfied]
    result.missingSteps = [
        step.criterion for step in clamped if not step.isSatisfied and step.awardedMarks <= 0
    ]
    return result


def _student_mcq_option_letter(
    item: MatchedQuestionAnswer,
    choice_labels: set[str],
) -> str | None:
    """Best-effort selected MCQ letter from answer/work/OCR (must be a printed option)."""
    for text in (item.studentAnswer, item.studentWork, item.ocrSliceText):
        choice = extract_mcq_choice(text)
        if choice and choice in choice_labels:
            return choice
    answer = (item.studentAnswer or "").strip()
    if answer:
        letters = _letters_in_answer(answer) & choice_labels
        if len(letters) == 1:
            return next(iter(letters))
    return None


def _official_mcq_option_letter(
    solution: QuestionSolution | None,
    choice_labels: set[str],
) -> str | None:
    """Official option letter from publish-time finalAnswer when uniquely identifiable."""
    if solution is None:
        return None
    blob = (solution.finalAnswer or "").strip()
    if not blob:
        return None
    choice = extract_mcq_choice(blob)
    if choice and choice in choice_labels:
        return choice
    letters = _letters_in_answer(blob) & choice_labels
    if len(letters) == 1:
        return next(iter(letters))
    return None


_PART_LABEL_RE = re.compile(
    r"(?=\(\s*(?:i{1,3}|iv|vi{0,3})\s*\))",
    re.IGNORECASE,
)


def _mcq_part_count(text: str) -> int:
    """How many sub-parts of this stem are themselves printed MCQs."""
    chunks = _PART_LABEL_RE.split(text or "")
    return sum(1 for chunk in chunks if parse_mcq_choices(chunk))


_ASSERTION_MARKER_RE = re.compile(r"Assertion\s*\(\s*A\s*\)", re.IGNORECASE)
_REASON_MARKER_RE = re.compile(r"Reason\s*\(\s*R\s*\)", re.IGNORECASE)
_CHOICE_LINE_RE = re.compile(r"(?m)^\s*\(([A-D])\)\s+(\S.+)$")

# Same four choices as ASSERTION_REASON_OPTIONS in the worksheet parser.
ASSERTION_REASON_CHOICES: list[tuple[str, str]] = [
    (
        "A",
        "Both Assertion (A) and Reason (R) are true, and Reason (R) is the correct explanation of Assertion (A).",
    ),
    (
        "B",
        "Both Assertion (A) and Reason (R) are true, but Reason (R) is NOT the correct explanation of Assertion (A).",
    ),
    (
        "C",
        "Assertion (A) is true, but Reason (R) is false.",
    ),
    (
        "D",
        "Assertion (A) is false, but Reason (R) is true.",
    ),
]


def _is_assertion_reason_stem(text: str) -> bool:
    return bool(_ASSERTION_MARKER_RE.search(text or "") and _REASON_MARKER_RE.search(text or ""))


def _printed_choice_lines(text: str) -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    seen: set[str] = set()
    for match in _CHOICE_LINE_RE.finditer(text or ""):
        label = match.group(1).upper()
        if label in seen:
            continue
        seen.add(label)
        found.append((label, match.group(2).strip()))
    return found if len(found) >= 4 else []


def question_with_assertion_choices(question: str) -> str:
    """Append the standard four choices when an assertion-reason stem has none."""
    if not _is_assertion_reason_stem(question):
        return question
    if _printed_choice_lines(question):
        return question
    block = "\n".join(f"({label}) {body}" for label, body in ASSERTION_REASON_CHOICES)
    return f"{question.rstrip()}\n\n{block}"


def _assertion_letter_from_prose(text: str, choices: list[tuple[str, str]]) -> str | None:
    """Map an official sentence onto one printed assertion-reason choice."""
    prose = re.sub(r"\s+", " ", (text or "").lower())
    if not prose or not choices:
        return None
    labels = {label for label, _ in choices}
    explicit = _letters_in_answer(text or "") & labels
    if len(explicit) == 1 and re.search(r"\(\s*[A-D]\s*\)", text or "", re.IGNORECASE):
        return next(iter(explicit))

    def score(body: str) -> int:
        choice = body.lower()
        points = 0
        both_true = "both" in prose and "true" in prose
        a_true = bool(re.search(r"\ba\b(?:\s+is)?\s+true\b", prose))
        r_true = bool(re.search(r"\br\b(?:\s+is)?\s+true\b", prose))
        a_false = bool(re.search(r"\ba\b(?:\s+is)?\s+false\b", prose))
        r_false = bool(re.search(r"\br\b(?:\s+is)?\s+false\b", prose))
        not_explain = bool(re.search(r"\bnot\b.{0,40}\b(?:explain|explan)", prose))
        explains = ("explain" in prose or "explan" in prose) and not not_explain
        if (both_true or (a_true and r_true)) and "both" in choice and "true" in choice:
            points += 2
        if not_explain and "not" in choice and ("explain" in choice or "explan" in choice):
            points += 3
        elif explains and ("explain" in choice or "explan" in choice) and "not" not in choice:
            points += 3
        if r_false and "reason" in choice and "false" in choice and "true" in choice:
            if choice.find("true") < choice.find("false"):
                points += 3
        if a_false and "assertion" in choice and "false" in choice and "true" in choice:
            if choice.find("false") < choice.find("true"):
                points += 3
        return points

    scored = sorted(((score(body), label) for label, body in choices), reverse=True)
    if scored[0][0] > 0 and (len(scored) == 1 or scored[0][0] > scored[1][0]):
        return scored[0][1]
    return None


def _award_correct_option(
    result: AiMarkingResult,
    max_marks: float,
    selected: str | None,
) -> AiMarkingResult:
    evidence = selected or ""
    reason = (
        f"Correct option {selected} on a 1-mark choice; "
        "full marks without requiring working."
    )
    feedback = f"You selected the correct option {selected}."
    rationale = (
        f"1-mark choice: selected option {selected} is correct; "
        "awarded full marks without requiring working."
    )
    result.awardedMarks = max_marks
    result.totalMarks = max_marks
    result.finalAnswerCorrect = True
    result.stepResults = [
        MarkingStepResult(
            stepId="s1",
            order=1,
            criterion="Correct option selected",
            maxMarks=max_marks,
            awardedMarks=max_marks,
            status="AWARDED",
            evidenceQuote=evidence,
            reason=reason,
            isSatisfied=True,
        )
    ]
    result.satisfiedSteps = ["Correct option selected"]
    result.missingSteps = []
    result.conceptualWeaknesses = []
    result.overallFeedback = feedback
    result.markingRationale = rationale
    result.improvementFocus = ""
    if not result.strengths:
        result.strengths = (
            [f"Selected the correct option {selected}."]
            if selected
            else ["Selected the correct options."]
        )
    return result


def _apply_correct_one_mark_mcq_full_award(
    result: AiMarkingResult,
    item: MatchedQuestionAnswer,
) -> AiMarkingResult:
    """Deterministic guard: a correct MCQ letter gets full marks, with no working.

    A stored answer key wins when it names one option. With no key, the guard
    still awards full marks when the marker itself set finalAnswerCorrect on a
    1-mark MCQ, or on a case study whose parts are all MCQs. A wrong stored
    letter is left untouched.
    """
    max_marks = round_half(float(item.maxMarks))
    if max_marks <= 0:
        return result
    if result.awardedMarks >= max_marks - 1e-9:
        return result

    if _is_assertion_reason_stem(item.question or "") and max_marks <= 1.0 + 1e-9:
        choices = _printed_choice_lines(item.question or "") or ASSERTION_REASON_CHOICES
        labels = {label for label, _ in choices}
        prose = item.solution.finalAnswer if item.solution else ""
        official = _official_mcq_option_letter(item.solution, labels) or _assertion_letter_from_prose(
            prose or "",
            choices,
        )
        selected = _student_mcq_option_letter(item, labels)
        if not official or selected != official:
            return result
        return _award_correct_option(result, max_marks, selected)

    part_count = _mcq_part_count(item.question or "")
    choices = parse_mcq_choices(item.question or "")
    single_mcq = bool(choices) and part_count <= 1
    case_mcqs = part_count >= 2
    if not single_mcq and not case_mcqs:
        return result
    if single_mcq and max_marks > 1.0 + 1e-9:
        return result

    choice_labels = {label for label, _ in choices} if choices else set("ABCD")
    official = _official_mcq_option_letter(item.solution, choice_labels) if single_mcq else None
    selected = _student_mcq_option_letter(item, choice_labels) if single_mcq else None
    if official:
        if not selected or selected != official:
            return result
    elif not result.finalAnswerCorrect:
        return result
    elif single_mcq and not selected:
        return result

    if case_mcqs:
        evidence = "correct MCQ parts"
        reason = (
            "Each case-study MCQ is binary. The marker marked the selected "
            "letters correct, so the question gets full marks with no working."
        )
        feedback = "The selected options are correct."
        rationale = (
            "Case-study MCQs: a correct letter on a part gets that part's "
            "full marks. No working is required."
        )
        result.awardedMarks = max_marks
        result.totalMarks = max_marks
        result.finalAnswerCorrect = True
        result.stepResults = [
            MarkingStepResult(
                stepId="s1",
                order=1,
                criterion="Correct option selected",
                maxMarks=max_marks,
                awardedMarks=max_marks,
                status="AWARDED",
                evidenceQuote=evidence,
                reason=reason,
                isSatisfied=True,
            )
        ]
        result.satisfiedSteps = ["Correct option selected"]
        result.missingSteps = []
        result.conceptualWeaknesses = []
        result.overallFeedback = feedback
        result.markingRationale = rationale
        result.improvementFocus = ""
        if not result.strengths:
            result.strengths = ["Selected the correct options."]
        return result
    return _award_correct_option(result, max_marks, selected)


def _ensure_minimal_evidence(
    result: AiMarkingResult,
    item: MatchedQuestionAnswer,
    *,
    strategy_used: str,
) -> AiMarkingResult:
    has_work = bool(
        (item.studentWork and item.studentWork.strip())
        or (item.studentAnswer and item.studentAnswer.strip())
    )
    if result.evidence is None:
        result.evidence = _minimal_evidence(
            has_student_work=has_work,
            extraction_confidence=item.extractionConfidence,
            strategy_used=strategy_used,
        )
    else:
        # Drop any dimensions the model may still emit; do not backfill 9-D.
        result.evidence.dimensions = []
        if result.evidence.provenance is None:
            result.evidence.provenance = EvidenceProvenance()
        result.evidence.provenance.extractedBy = result.evidence.provenance.extractedBy or "corrector"
        result.evidence.provenance.extractionModelVersion = (
            result.evidence.provenance.extractionModelVersion or EVIDENCE_MODEL_VERSION
        )
        result.evidence.provenance.promptVersion = (
            result.evidence.provenance.promptVersion or EVIDENCE_PROMPT_VERSION
        )
        if result.evidence.confidences.ocr is None and item.extractionConfidence is not None:
            result.evidence.confidences.ocr = float(item.extractionConfidence)
        if result.evidence.cognitive is None:
            result.evidence.cognitive = EvidenceCognitive()
        result.evidence.cognitive.strategyUsed = strategy_used or "unknown"
        if result.evidence.cognitive.bloomLevel is None:
            result.evidence.cognitive.bloomLevel = "unknown"
    return result


def _to_ai_marking_result(combined: CombinedMarkResult) -> AiMarkingResult:
    return AiMarkingResult(
        awardedMarks=combined.awardedMarks,
        totalMarks=combined.totalMarks,
        finalAnswerCorrect=combined.finalAnswerCorrect,
        overallFeedback=combined.overallFeedback,
        markingRationale=combined.markingRationale,
        strengths=list(combined.strengths or []),
        conceptualWeaknesses=list(combined.conceptualWeaknesses or []),
        improvementFocus=combined.improvementFocus or "",
        evidence=combined.evidence,
        stepResults=list(combined.stepResults or []),
        satisfiedSteps=list(combined.satisfiedSteps or []),
        missingSteps=list(combined.missingSteps or []),
    )


def _fallback_mark_result(
    item: MatchedQuestionAnswer,
    *,
    max_marks: float,
) -> AiMarkingResult:
    has_official = bool(
        item.solution
        and (
            (item.solution.finalAnswer or "").strip()
            or (item.solution.keyIdea or "").strip()
        )
    )
    plan = fallback_alignment(max_marks=max_marks, has_official_answer=has_official)
    steps = [
        MarkingStepResult(
            stepId=criterion.stepId,
            order=criterion.order,
            criterion=criterion.criterion,
            maxMarks=float(criterion.maxMarks),
            awardedMarks=0.0,
            status="NOT_ATTEMPTED",
            evidenceQuote="(none)",
            reason="Automatic marking failed; teacher review needed.",
            isSatisfied=False,
        )
        for criterion in plan.criteria
    ]
    return AiMarkingResult(
        awardedMarks=0.0,
        totalMarks=max_marks,
        finalAnswerCorrect=None,
        overallFeedback="We could not mark this question automatically. Please ask your teacher to review.",
        markingRationale=plan.validityReason or "Marking failed.",
        strengths=[],
        conceptualWeaknesses=[],
        improvementFocus="Ask your teacher to check this answer.",
        evidence=_minimal_evidence(
            has_student_work=True,
            extraction_confidence=item.extractionConfidence,
            strategy_used=plan.methodLabel,
        ),
        stepResults=steps,
        satisfiedSteps=[],
        missingSteps=[step.criterion for step in steps],
    )


def render_class_level_for_prompt(class_level: int | None) -> str:
    """Human-readable class bound for Part A/B prompts."""
    if class_level is None:
        return "unknown — stay within the question stem"
    return f"Class {int(class_level)} (NCERT)"


def build_combined_mark_prompt(item: MatchedQuestionAnswer, *, student_work: str, student_answer: str) -> str:
    """Stitch Part A (align) + Part B (mark) with shared field substitution."""
    from app.prompt_pack import is_hindi_maths

    if is_hindi_maths(item.language, item.subject):
        template = hindi_combined_mark_template()
        internal_choice_rules = render_hindi_internal_choice_rules(item)
    else:
        template = combined_mark_template(item.subject)
        internal_choice_rules = render_internal_choice_rules(item)
    return format_prompt_template(
        template,
        max_marks=item.maxMarks,
        question_number=item.questionNumber,
        question=question_with_assertion_choices(item.question or ""),
        official_answer_key=render_official_answer_key(item.solution),
        student_work=student_work or "(none extracted)",
        student_answer=student_answer,
        internal_choice_rules=internal_choice_rules,
        ocr_slice=(item.ocrSliceText or "").strip() or "(none)",
        extraction_confidence=item.extractionConfidence if item.extractionConfidence is not None else 0.5,
        class_level=render_class_level_for_prompt(item.classLevel),
    )


async def mark_with_ai(item: MatchedQuestionAnswer) -> MarkWithPrompt:
    # noAttempt is a mapper-computed flag, not a gate: as long as any work,
    # answer, or raw OCR slice exists, let the marker see it.
    if (
        not (item.studentWork and item.studentWork.strip())
        and not (item.studentAnswer and item.studentAnswer.strip())
        and not (item.ocrSliceText and item.ocrSliceText.strip())
    ):
        return MarkWithPrompt(result=_no_attempt_result(item), rendered_prompt=None)

    student_work = (item.studentWork or "").strip()
    if not student_work and item.ocrSliceText:
        student_work = item.ocrSliceText.strip()
    student_answer = (item.studentAnswer or "").strip() or "(none extracted)"

    prompt = build_combined_mark_prompt(
        item,
        student_work=student_work or "(none extracted)",
        student_answer=student_answer,
    )

    reference_images = [
        {
            "mimeType": image.mimeType,
            "dataBase64": image.dataBase64,
            **({"label": image.label} if image.label else {}),
        }
        for image in (item.referenceImages or [])
        if image.dataBase64
    ]

    try:
        with trace_label(f"mark_q{item.questionNumber}"):
            combined = await structured(
                prompt,
                CombinedMarkResult,
                images=reference_images or None,
            )
    except Exception:
        fallback = _fallback_mark_result(item, max_marks=float(item.maxMarks))
        return MarkWithPrompt(
            result=_apply_correct_one_mark_mcq_full_award(fallback, item),
            rendered_prompt=prompt,
        )

    if not combined.stepResults and not combined.criteria:
        fallback = _fallback_mark_result(item, max_marks=float(item.maxMarks))
        return MarkWithPrompt(
            result=_apply_correct_one_mark_mcq_full_award(fallback, item),
            rendered_prompt=prompt,
        )

    # If the model returned criteria but empty stepResults, synthesize zero awards.
    if not combined.stepResults and combined.criteria:
        combined.stepResults = [
            MarkingStepResult(
                stepId=criterion.stepId,
                order=criterion.order,
                criterion=criterion.criterion,
                maxMarks=float(criterion.maxMarks),
                awardedMarks=0.0,
                status="NOT_ATTEMPTED",
                evidenceQuote="(none)",
                reason="No step award returned.",
                isSatisfied=False,
            )
            for criterion in combined.criteria
        ]

    strategy = (combined.methodLabel or combined.methodId or "unknown").strip() or "unknown"
    result = _to_ai_marking_result(combined)
    result = _normalize_mark_ledger(result, float(item.maxMarks))
    result = _ensure_minimal_evidence(result, item, strategy_used=strategy)
    result = _apply_correct_one_mark_mcq_full_award(result, item)

    return MarkWithPrompt(result=result, rendered_prompt=prompt)
