"""Detect CBSE internal-choice ("OR") alternatives inside one question.

A true internal choice offers two full alternatives separated by a printed OR —
the student answers either one for the same marks. The word "or" inside a
sentence ("rational or irrational") must never trigger this.

Two shapes are recognised, in priority order:
1. a standalone printed OR separator between the alternatives;
2. exactly two capital (A)/(B) alternative labels at line starts, which is how
   the boards print internal choice and what survives when OCR/extraction drops
   the centred OR line.
"""

from __future__ import annotations

import re
from typing import Optional

from app.schemas import ExtractedQuestion, OrBranch

# Printed OR / अथवा centered on its own line (optionally parenthesised).
_STANDALONE_OR_RE = re.compile(r"(?m)^[ \t]*(?:\(?OR\)?|अथवा)[ \t]*$")
# Uppercase OR / Hindi अथवा with spaces: "... = 305 OR (b) ...".
# Lowercase "or" never matches. Short sides like "5 OR 6" are rejected later.
_INLINE_OR_RE = re.compile(r"[ \t]+(?:OR|अथवा)[ \t]+")
_HAS_OR_RE = re.compile(r"(?:OR|अथवा)")
_BRANCH_LABEL_RE = re.compile(r"^\s*\(?\s*([AB])\s*\)[\s.:]*", re.IGNORECASE)
_QUESTION_SIGNAL_RE = re.compile(
    r"\b(find|prove|show|calculate|evaluate|determine|solve|draw|construct|"
    r"verify|justify|state|write|which|what|how|is|are|express|obtain)\b|"
    r"ज्ञात|हल|लिखि|सिद्ध|गणना|जाँच|बताइ|निकाल|कितना|क्या|कौन|प्रमाण|\?",
    re.IGNORECASE,
)
_OPTION_LABEL_RE = re.compile(r"\(\s*([a-eA-E])\s*\)")
# Alternative label at the start of a line, optionally behind a roman sub-part
# marker: "(A) ...", "(iii) (B) ...". Capitals only — lowercase (a)/(b) are
# ordinary sub-parts unless a printed OR sits between them.
_ALTERNATIVE_LABEL_RE = re.compile(
    r"(?m)^[ \t]*(?:\(\s*[ivx]+\s*\)[ \t.:]*)?\(\s*([A-D])\s*\)[ \t.:]*"
)
_LOWERCASE_LABEL_RE = re.compile(
    r"(?m)^[ \t]*(?:\(\s*[ivx]+\s*\)[ \t.:]*)?\(\s*([ab])\s*\)[ \t.:]*"
)

# Roman sub-part marker at a line start: "(i)", "(ii) ...".
_SUBPART_MARKER_RE = re.compile(r"(?m)^[ \t]*\(\s*([ivx]+)\s*\)")

MIN_BRANCH_LEN = 25
_NUMBER_ONLY_RE = re.compile(r"^(?:Q\s*)?\d+\.?$", re.IGNORECASE)
_TOP_LEVEL_LETTER_RE = re.compile(r"^\(?\s*([A-Za-z])\s*\)")


def _looks_like_mcq(text: str) -> bool:
    """Three or more distinct (a)–(e) labels means answer options, not OR branches."""
    labels = {match.group(1).upper() for match in _OPTION_LABEL_RE.finditer(text)}
    return len(labels) >= 3


def _is_valid_branch(text: str) -> bool:
    stripped = text.strip()
    return len(stripped) >= MIN_BRANCH_LEN and bool(_QUESTION_SIGNAL_RE.search(stripped))


def _choice_is_only_for_a_subpart(head: str) -> bool:
    """True when the text ahead of the second branch holds several sub-parts.

    A case study kept as one item ends "(i) … (ii) … (iii) (A) … OR (B) …": the
    choice belongs to the last sub-part, not the whole item, so splitting here
    would turn the passage and the compulsory parts into a fake alternative.
    """
    return len({m.group(1).lower() for m in _SUBPART_MARKER_RE.finditer(head)}) >= 2


def _split_branch(raw: str, default_label: str) -> OrBranch:
    """Peel printed (A)/(B) labels off the front of a branch.

    Papers that print the labels in a narrow left-hand column can yield both
    labels ahead of the first branch's text, so consecutive labels are stripped
    and the first one wins.
    """
    stripped = raw.strip()
    label: str | None = None
    while True:
        match = _BRANCH_LABEL_RE.match(stripped)
        if not match:
            break
        remainder = stripped[match.end() :].strip()
        if not remainder:
            break
        if label is None:
            label = match.group(1).upper()
        stripped = remainder
    return OrBranch(label=label or default_label, text=stripped)


def _split_on_or_separator(text: str) -> Optional[list[OrBranch]]:
    if not _HAS_OR_RE.search(text):
        return None
    separator = _STANDALONE_OR_RE.search(text) or _INLINE_OR_RE.search(text)
    if not separator:
        return None

    # First separator only — a second OR line inside a branch is kept verbatim.
    first = text[: separator.start()]
    second = text[separator.end() :]
    if not _is_valid_branch(first) or not _is_valid_branch(second):
        return None
    if _choice_is_only_for_a_subpart(first):
        return None

    branch_a = _split_branch(first, "A")
    branch_b = _split_branch(second, "B")
    if branch_a.label == branch_b.label:
        branch_a.label, branch_b.label = "A", "B"
    return [branch_a, branch_b]


def _split_on_lowercase_labels(text: str) -> Optional[list[OrBranch]]:
    """Lowercase (a)/(b) branches only when a printed OR sits strictly between them."""
    if not _HAS_OR_RE.search(text):
        return None
    separator = _STANDALONE_OR_RE.search(text) or _INLINE_OR_RE.search(text)
    if not separator:
        return None
    matches = list(_LOWERCASE_LABEL_RE.finditer(text))
    if len(matches) != 2:
        return None
    if [match.group(1).lower() for match in matches] != ["a", "b"]:
        return None
    if not (matches[0].end() <= separator.start() < matches[1].start()):
        return None
    first = text[matches[0].end() : separator.start()]
    second = text[separator.end() :]
    if not _is_valid_branch(first) or not _is_valid_branch(second):
        return None
    if _choice_is_only_for_a_subpart(text[: matches[1].start()]):
        return None
    return [
        OrBranch(label="A", text=first.strip()),
        OrBranch(label="B", text=second.strip()),
    ]


def _split_on_alternative_labels(text: str) -> Optional[list[OrBranch]]:
    """Fallback for papers whose centred OR line is lost in OCR/extraction."""
    matches = list(_ALTERNATIVE_LABEL_RE.finditer(text))
    # Exactly one (A) and one (B), nothing else: three or more alternatives is a
    # numbered part list or a bad extraction, not a two-way choice.
    if len(matches) != 2:
        return None
    if [match.group(1).upper() for match in matches] != ["A", "B"]:
        return None

    first = text[matches[0].end() : matches[1].start()]
    second = text[matches[1].end() :]
    if not _is_valid_branch(first) or not _is_valid_branch(second):
        return None
    if _choice_is_only_for_a_subpart(text[: matches[1].start()]):
        return None
    return [
        OrBranch(label="A", text=first.strip()),
        OrBranch(label="B", text=second.strip()),
    ]


def _top_level_letter(label: str | None) -> str | None:
    match = _TOP_LEVEL_LETTER_RE.match((label or "").strip())
    return match.group(1).lower() if match else None


def branches_from_numbered_subquestions(
    question: str | None,
    passage: str | None,
    subquestions,
) -> Optional[list[OrBranch]]:
    """Recover a whole-question OR whose printed OR line was dropped.

    The parent text is only the question number, and the parts split into
    exactly two top-level alternatives, (a) and (b). A longer part list stays
    compulsory. An OR inside one part is left inside that part.
    """
    if not _NUMBER_ONLY_RE.fullmatch((question or "").strip()):
        return None
    if (passage or "").strip():
        return None
    parts = list(subquestions or [])
    if len(parts) < 2:
        return None
    grouped: dict[str, list] = {}
    order: list[str] = []
    for part in parts:
        letter = _top_level_letter(getattr(part, "questionNumber", None))
        body = (getattr(part, "body", None) or "").strip()
        if letter is None or not body:
            return None
        if _HAS_OR_RE.search(body):
            return None
        if letter not in grouped:
            order.append(letter)
            grouped[letter] = []
        grouped[letter].append(part)
    if order != ["a", "b"]:
        return None
    # Two single parts are a normal (a) and (b). A dropped OR leaves one full
    # alternative beside another alternative that still has its own parts.
    if len(grouped["a"]) == 1 and len(grouped["b"]) == 1:
        return None

    branches: list[OrBranch] = []
    for letter in order:
        lines = []
        sub_parts = []
        for part in grouped[letter]:
            label = (part.questionNumber or "").strip()
            body = part.body.strip()
            lines.append(f"{label} {body}".strip())
            sub_parts.append(body)
        text = "\n".join(lines)
        if not _is_valid_branch(text):
            return None
        branches.append(OrBranch(label=letter, text=text, subParts=sub_parts))
    return branches


def _detect_for_item(item: ExtractedQuestion) -> tuple[Optional[list[OrBranch]], bool]:
    detected = detect_or_branches(item.question)
    if detected:
        return detected, False
    recovered = branches_from_numbered_subquestions(
        item.question, item.passage, item.subQuestions
    )
    return recovered, recovered is not None


def apply_detected_or(item: ExtractedQuestion) -> ExtractedQuestion:
    """Store a detected whole-question choice on orBranches.

    Existing branches are kept. A choice recovered from subquestions is removed
    from the compulsory part list so those parts are not required of every student.
    """
    if item.orBranches and len(item.orBranches) == 2 and all(
        (branch.text or "").strip() for branch in item.orBranches
    ):
        item.hasInternalChoice = True
        return item
    detected, from_parts = _detect_for_item(item)
    item.orBranches = detected
    item.hasInternalChoice = bool(detected)
    if from_parts:
        item.subQuestions = None
    return item


def detect_or_branches(text: str | None) -> Optional[list[OrBranch]]:
    """Return two OrBranch alternatives when the text holds a true internal choice."""
    if not text:
        return None
    if _looks_like_mcq(text):
        return None
    return (
        _split_on_or_separator(text)
        or _split_on_lowercase_labels(text)
        or _split_on_alternative_labels(text)
    )


def annotate_or_branches(items: list[ExtractedQuestion]) -> list[ExtractedQuestion]:
    """Set orBranches from deterministic detection on every item.

    Detection is authoritative: `orBranches` is part of the extraction response
    schema, so the model sometimes fills it with malformed guesses. Anything it
    returns is discarded in favour of the parse.
    """
    for item in items:
        detected, from_parts = _detect_for_item(item)
        item.orBranches = detected
        item.hasInternalChoice = bool(detected)
        if from_parts:
            item.subQuestions = None
    return items
