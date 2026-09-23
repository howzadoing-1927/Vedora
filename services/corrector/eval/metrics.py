"""Metrics helpers for worksheet extraction evaluation.

Also hosts the raw-OCR scoring primitives used by the answer-sheet OCR error
harness: LaTeX-aware ``canonicalize`` (so cosmetically different but equivalent
math scores as identical), a canonical ``character_error_rate`` (CER), and a
deterministic Levenshtein-backtrace ``edit_regions`` alignment. The regions are
the substrate the rule-based error classifier labels, and by construction the
sum of region ``size`` equals the Levenshtein distance of the canonical strings
(the "accounting" invariant the tests assert).
"""

from __future__ import annotations

import re
from dataclasses import dataclass


def levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i]
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            curr.append(min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


def body_similarity(actual: str, expected_fragment: str) -> float:
    if not expected_fragment:
        return 1.0
    if expected_fragment in actual:
        return 1.0
    dist = levenshtein(actual, expected_fragment)
    denom = max(len(actual), len(expected_fragment), 1)
    return max(0.0, 1.0 - dist / denom)


def count_accuracy(actual: int, expected_min: int, expected_max: int) -> float:
    if expected_min <= actual <= expected_max:
        return 1.0
    if actual < expected_min:
        return actual / expected_min if expected_min else 0.0
    overflow = actual - expected_max
    return max(0.0, 1.0 - overflow / max(expected_max, 1))


# --------------------------------------------------------------------------
# Raw-OCR canonicalization + CER + alignment
# --------------------------------------------------------------------------

# Math delimiters that carry no semantic meaning: the same expression can be
# wrapped in any of these, so they are stripped before scoring.
_DELIMITER_PATTERNS = (
    r"\\begin\{[^}]*\}",
    r"\\end\{[^}]*\}",
    r"\\\[",
    r"\\\]",
    r"\\\(",
    r"\\\)",
    r"\$\$",
    r"\$",
)
_DELIMITER_RE = re.compile("|".join(_DELIMITER_PATTERNS))
_LEFT_RE = re.compile(r"\\left(?![a-zA-Z])")
_RIGHT_RE = re.compile(r"\\right(?![a-zA-Z])")
_INTRA_WS_RE = re.compile(r"[ \t]+")


def canonicalize(text: str) -> str:
    """Collapse cosmetic-only LaTeX differences to a comparable normal form.

    Neutralizes delimiter style (``\\[..\\]`` vs ``$$..$$`` vs ``equation*``),
    ``\\dfrac``/``\\tfrac`` vs ``\\frac``, ``\\left``/``\\right`` sizing, and
    whitespace. Line structure is preserved (blank lines dropped, intra-line
    runs collapsed) so dropped-line errors remain visible. Algebra is left
    literal on purpose: reordering (``y+1`` vs ``1+y``) is a real OCR error for
    faithful transcription, not a formatting nicety, so it is NOT normalized.
    """
    if not text:
        return ""
    s = text.replace("\r\n", "\n").replace("\r", "\n")
    s = _DELIMITER_RE.sub(" ", s)
    s = s.replace("\\dfrac", "\\frac").replace("\\tfrac", "\\frac")
    s = _LEFT_RE.sub("", s)
    s = _RIGHT_RE.sub("", s)
    lines = []
    for line in s.split("\n"):
        line = _INTRA_WS_RE.sub(" ", line).strip()
        if line:
            lines.append(line)
    result = "\n".join(lines)
    # Optional safety pass reusing the app's own debris stripper (unmatched
    # delimiters, stray braces). Imported lazily so the pure metric helpers
    # above stay importable without the app/pydantic dependency.
    try:
        from app.utils import strip_latex_debris

        result = strip_latex_debris(result)
    except Exception:
        pass
    return result


def character_error_rate(ref: str, pred: str, *, canonical: bool = True) -> float:
    """CER = Levenshtein(ref, pred) / len(ref), on canonicalized strings by default.

    0.0 is perfect; can exceed 1.0 when the prediction is much longer/garbled.
    """
    r = canonicalize(ref) if canonical else (ref or "")
    p = canonicalize(pred) if canonical else (pred or "")
    if not r and not p:
        return 0.0
    return levenshtein(r, p) / max(len(r), 1)


@dataclass(frozen=True)
class EditRegion:
    """A contiguous run of non-equal edit operations between two equal anchors.

    ``size`` is the number of single-character edits (substitutions +
    deletions + insertions) inside the region. Summed across all regions it
    equals ``levenshtein(ref, pred)``.
    """

    ref_start: int
    pred_start: int
    ref_text: str
    pred_text: str
    size: int


def _edit_ops(a: str, b: str) -> list[tuple[str, str, str]]:
    """Deterministic Levenshtein backtrace → list of (op, a_char, b_char).

    op is one of equal/sub/del/ins. Ties are broken in a fixed priority
    (equal, then sub, then del, then ins) so the alignment is stable.
    """
    m, n = len(a), len(b)
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(1, m + 1):
        dp[i][0] = i
    for j in range(1, n + 1):
        dp[0][j] = j
    for i in range(1, m + 1):
        ai = a[i - 1]
        for j in range(1, n + 1):
            cost = 0 if ai == b[j - 1] else 1
            dp[i][j] = min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)

    ops: list[tuple[str, str, str]] = []
    i, j = m, n
    while i > 0 or j > 0:
        if i > 0 and j > 0 and a[i - 1] == b[j - 1] and dp[i][j] == dp[i - 1][j - 1]:
            ops.append(("equal", a[i - 1], b[j - 1]))
            i -= 1
            j -= 1
        elif i > 0 and j > 0 and dp[i][j] == dp[i - 1][j - 1] + 1:
            ops.append(("sub", a[i - 1], b[j - 1]))
            i -= 1
            j -= 1
        elif i > 0 and dp[i][j] == dp[i - 1][j] + 1:
            ops.append(("del", a[i - 1], ""))
            i -= 1
        else:
            ops.append(("ins", "", b[j - 1]))
            j -= 1
    ops.reverse()
    return ops


def edit_regions(ref: str, pred: str, *, canonical: bool = True) -> list[EditRegion]:
    """Align ref/pred and return the non-equal edit regions, left to right."""
    a = canonicalize(ref) if canonical else (ref or "")
    b = canonicalize(pred) if canonical else (pred or "")
    ops = _edit_ops(a, b)

    regions: list[EditRegion] = []
    ai = bi = 0
    cur: dict | None = None

    def _flush() -> None:
        nonlocal cur
        if cur is not None:
            regions.append(
                EditRegion(
                    ref_start=cur["ref_start"],
                    pred_start=cur["pred_start"],
                    ref_text=cur["ref"],
                    pred_text=cur["pred"],
                    size=cur["size"],
                )
            )
            cur = None

    for op, ca, cb in ops:
        if op == "equal":
            _flush()
            ai += 1
            bi += 1
            continue
        if cur is None:
            cur = {"ref_start": ai, "pred_start": bi, "ref": "", "pred": "", "size": 0}
        if op == "sub":
            cur["ref"] += ca
            cur["pred"] += cb
            cur["size"] += 1
            ai += 1
            bi += 1
        elif op == "del":
            cur["ref"] += ca
            cur["size"] += 1
            ai += 1
        else:  # ins
            cur["pred"] += cb
            cur["size"] += 1
            bi += 1
    _flush()
    return regions
