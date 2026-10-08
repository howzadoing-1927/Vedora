"""Question-level OCR comparison by content tokens.

Version ``token-compare-2``. Tokenization and alignment are ordinary code.
A faithfully copied wrong answer still matches. ``2/4`` is not ``1/2``.

The match rule is unchanged: the longest identical run of at least two tokens
may be removed even when the two copies sit in different places, and what
remains aligns left to right. Runs of one token are not removed in that pass.

A span the parser cannot read is ``unresolved``. It is not a confirmed miss
and it is not a match. The rest of the question still compares.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

from eval.ocr_pair_score import extract_blocks

COMPARATOR_VERSION = "token-compare-2"
REFERENCE_CORRECTION_VERSION = "reference-corrections-1"

_CORRECTIONS_PATH = (
    Path(__file__).resolve().parent / "ocr-gt" / "reference-corrections" / "v1.json"
)

# Pipeline page join, and only that. A student sentence that mentions a file
# name does not match.
_BANNER_RE = re.compile(r"^File [1-9]\d*: .+-preprocessed\.png\s*$")
_HEADING_RE = re.compile(
    r"^(?:(?P<again>Again)\s+)?(?P<abbr>D\.B\.S\.?|DBS|S\.B\.S\.?|SBS)\s*$",
    re.IGNORECASE,
)
_BLOCK_RE = re.compile(
    r"\[(TEXT|DIAGRAM) q=[^\]]+\].*?\[/\1\]",
    re.DOTALL,
)
_TEXT_OPEN_RE = re.compile(r"\[TEXT q=([^\]]+)\]")

_SKIP_COMMANDS = {"left", "right", "quad", "qquad", "bigl", "bigr", "Bigl", "Bigr"}
_TEXT_COMMANDS = {"text", "mathrm", "mathbf", "operatorname"}
_TIGHT_SIGNS = set("^_*'")
_WEAK_SIGNS = set("+-=")
_STRIKE_OPEN = "[STRIKE]"
_STRIKE_CLOSE = "[ENDSTRIKE]"


@dataclass(frozen=True)
class Token:
    kind: str
    key: tuple
    raw: str
    start: int
    end: int
    struck: bool = False
    diagnostic: str | None = None
    recovery: str | None = None
    numerator: tuple = ()
    denominator: tuple = ()

    @property
    def unresolved(self) -> bool:
        return self.kind == "unresolved"


@dataclass
class TokenizeResult:
    tokens: list[Token]
    banners: list[dict] = field(default_factory=list)


def load_reference_corrections(path: Path | None = None) -> list[dict]:
    source = path or _CORRECTIONS_PATH
    if not source.is_file():
        return []
    payload = json.loads(source.read_text(encoding="utf-8"))
    return list(payload.get("corrections") or [])


def apply_reference_corrections(
    text: str, corrections: list[dict] | None = None
) -> tuple[str, list[dict]]:
    """Replace reference-encoding spans. The human file on disk is not edited."""
    applied: list[dict] = []
    updated = text
    for item in corrections if corrections is not None else load_reference_corrections():
        original = item["original"]
        if original and original in updated:
            updated = updated.replace(original, item["corrected"], 1)
            applied.append(item)
    return updated, applied


def peel_banners(text: str) -> tuple[str, list[dict]]:
    """Drop pipeline ``File N: …-preprocessed.png`` lines. Record where they were."""
    removed: list[dict] = []
    kept: list[str] = []
    question: str | None = None
    in_text = False
    for lineno, line in enumerate(text.splitlines(), start=1):
        if _BANNER_RE.match(line):
            removed.append(
                {
                    "line": lineno,
                    "text": line.strip(),
                    "question": question if in_text else None,
                }
            )
            continue
        kept.append(line)
        opened = _TEXT_OPEN_RE.search(line)
        if opened:
            question = opened.group(1).strip()
            in_text = True
        if "[/TEXT]" in line:
            in_text = False
            question = None
    return "\n".join(kept), removed


def uncovered_student_text(text: str) -> str:
    """Student writing that is outside ``[TEXT]`` and ``[DIAGRAM]`` blocks.

    Page banners must already have been peeled. This span is not assigned to
    a question.
    """
    return _BLOCK_RE.sub("", text or "").strip()


def tokenize(text: str) -> TokenizeResult:
    """Tokenize one question body or a fragment. Banners inside it are removed.

    A heading line is its own token. Other lines stay in one stream so a
    fraction whose denominator starts on the next line is still one fraction.
    """
    cleaned, banners = peel_banners(text or "")
    ranges = _strike_ranges(cleaned)
    tokens: list[Token] = []
    offset = 0
    chunk: list[str] = []
    chunk_at: int | None = None

    def flush() -> None:
        nonlocal chunk, chunk_at
        if not chunk:
            return
        parser = _Parser("".join(chunk), ranges, base=chunk_at or 0)
        tokens.extend(parser.parse_sequence(stop=""))
        chunk = []
        chunk_at = None

    for line in cleaned.splitlines(keepends=True):
        body = line[:-1] if line.endswith("\n") else line
        heading = _heading_tokens(body, offset, ranges)
        if heading is not None:
            flush()
            tokens.extend(heading)
        else:
            if chunk_at is None:
                chunk_at = offset
            chunk.append(line)
        offset += len(line)
    flush()
    return TokenizeResult(tokens=tokens, banners=banners)


def compare_question(ref: str, pred: str) -> dict:
    """Compare two question bodies. Returns equivalent, different, or incomplete."""
    ref_result = tokenize(ref)
    pred_result = tokenize(pred)
    return _comparison(
        ref_result.tokens,
        pred_result.tokens,
        ref_banners=ref_result.banners,
        pred_banners=pred_result.banners,
    )


def compare_documents(ref: str, pred: str, *, correct_reference: bool = True) -> dict:
    """Compare two sheet transcriptions, one question at a time."""
    applied: list[dict] = []
    ref_text = ref or ""
    if correct_reference:
        ref_text, applied = apply_reference_corrections(ref_text)
    ref_clean, ref_banners = peel_banners(ref_text)
    pred_clean, pred_banners = peel_banners(pred or "")
    ref_blocks = [block for block in extract_blocks(ref_clean) if block["kind"] == "TEXT"]
    pred_blocks = [block for block in extract_blocks(pred_clean) if block["kind"] == "TEXT"]
    ref_by_q: dict[str, list[str]] = {}
    pred_by_q: dict[str, list[str]] = {}
    for block in ref_blocks:
        ref_by_q.setdefault(block["q"], []).append(block["body"])
    for block in pred_blocks:
        pred_by_q.setdefault(block["q"], []).append(block["body"])

    questions = []
    seen = []
    for q in sorted(set(ref_by_q) | set(pred_by_q), key=_q_sort):
        in_ref = q in ref_by_q
        in_pred = q in pred_by_q
        if in_ref and in_pred:
            body_ref = "\n".join(ref_by_q[q])
            body_pred = "\n".join(pred_by_q[q])
            item = compare_question(body_ref, body_pred)
            item["q"] = q
            item["coverage"] = "paired"
            questions.append(item)
            seen.append(q)
            continue
        questions.append(
            {
                "q": q,
                "coverage": "missing_on_pred" if in_ref else "missing_on_ref",
                "status": "different",
                "differences": [
                    {
                        "state": "different",
                        "role": "missing_question" if in_ref else "invented_question",
                        "ref": {"raw": "\n".join(ref_by_q[q])} if in_ref else None,
                        "pred": {"raw": "\n".join(pred_by_q[q])} if in_pred else None,
                    }
                ],
                "unresolved": [],
                "equivalent_runs": 0,
            }
        )
    return {
        "comparator_version": COMPARATOR_VERSION,
        "reference_correction_version": REFERENCE_CORRECTION_VERSION if applied else None,
        "reference_corrections_applied": applied,
        "banners_removed": {"ref": ref_banners, "pred": pred_banners},
        "uncovered_student_text": {
            "ref": uncovered_student_text(ref_clean),
            "pred": uncovered_student_text(pred_clean),
        },
        "questions": questions,
    }


def legacy_tokenize(text: str) -> list[str]:
    """The trial tokenizer that split headings, leaked ``frac``, and kept banners.

    Used only to explain which mismatches the repair removed. Not a score.
    """
    parts = re.split(r"(\[STRIKE\].*?\[ENDSTRIKE\])", text or "", flags=re.I | re.S)
    tokens: list[str] = []
    for part in parts:
        matched = re.fullmatch(r"\[STRIKE\](.*)\[ENDSTRIKE\]", part, flags=re.I | re.S)
        inner = _legacy_fold_fracs(matched.group(1) if matched else part)
        for tok in _legacy_plain(inner):
            tokens.append(("struck " + tok) if matched else tok)
    return tokens


def walk_tokens(tokens: list[Token]):
    for token in tokens:
        yield token
        if token.numerator or token.denominator:
            yield from walk_tokens(list(token.numerator))
            yield from walk_tokens(list(token.denominator))


def compare_token_lists(ref: list[Token], pred: list[Token]) -> dict:
    """Align two token lists with the same rule as a question comparison."""
    return _comparison(ref, pred, ref_banners=[], pred_banners=[])


def alignment_outcomes(ref: list[Token], pred: list[Token]) -> dict:
    """How each reference token fared, plus prediction tokens with no partner.

    ``match`` slots are the long runs and the leftover pairs whose keys agree.
    A parse failure stays ``unresolved`` and is not a confirmed difference.
    """
    ref_left = list(enumerate(ref))
    pred_left = list(enumerate(pred))
    while True:
        found = _longest_run(
            [token for _, token in ref_left],
            [token for _, token in pred_left],
        )
        if found is None:
            break
        length, i, j = found
        del ref_left[i : i + length]
        del pred_left[j : j + length]
    slots: dict[int, dict] = {
        index: {"state": "match", "pred": None} for index in range(len(ref))
    }
    invented = []
    limit = max(len(ref_left), len(pred_left))
    for index in range(limit):
        ref_pair = ref_left[index] if index < len(ref_left) else None
        pred_pair = pred_left[index] if index < len(pred_left) else None
        ref_tok = ref_pair[1] if ref_pair else None
        pred_tok = pred_pair[1] if pred_pair else None
        if ref_tok is not None and pred_tok is not None and ref_tok.key == pred_tok.key:
            continue
        if (ref_tok is not None and ref_tok.unresolved) or (
            pred_tok is not None and pred_tok.unresolved
        ):
            if ref_pair is not None:
                slots[ref_pair[0]] = {
                    "state": "unresolved",
                    "reason": _unresolved_reason(ref_tok, pred_tok),
                    "pred": _token_public(pred_tok),
                }
            else:
                invented.append(
                    {
                        "state": "unresolved",
                        "reason": _unresolved_reason(None, pred_tok),
                        "pred": _token_public(pred_tok),
                    }
                )
            continue
        if ref_pair is None:
            invented.append({"state": "invented", "pred": _token_public(pred_tok)})
            continue
        state = "missing" if pred_tok is None else "wrong"
        slots[ref_pair[0]] = {"state": state, "pred": _token_public(pred_tok)}
    return {"ref": [slots[index] for index in range(len(ref))], "invented": invented}


def _comparison(
    ref_tokens: list[Token],
    pred_tokens: list[Token],
    *,
    ref_banners: list[dict],
    pred_banners: list[dict],
) -> dict:
    matched_runs, ref_left, pred_left = _peel_long_runs(ref_tokens, pred_tokens)
    differences = []
    unresolved = []
    limit = max(len(ref_left), len(pred_left))
    for index in range(limit):
        ref_tok = ref_left[index] if index < len(ref_left) else None
        pred_tok = pred_left[index] if index < len(pred_left) else None
        if ref_tok is not None and pred_tok is not None and ref_tok.key == pred_tok.key:
            continue
        if (ref_tok is not None and ref_tok.unresolved) or (
            pred_tok is not None and pred_tok.unresolved
        ):
            unresolved.append(
                {
                    "state": "unresolved",
                    "reason": _unresolved_reason(ref_tok, pred_tok),
                    "ref": _token_public(ref_tok),
                    "pred": _token_public(pred_tok),
                }
            )
            continue
        if ref_tok is None:
            role = "invented"
        elif pred_tok is None:
            role = "missing"
        else:
            role = "wrong"
        differences.append(
            {
                "state": "different",
                "role": role,
                "ref": _token_public(ref_tok),
                "pred": _token_public(pred_tok),
            }
        )
    if unresolved:
        status = "incomplete"
    elif differences:
        status = "different"
    else:
        status = "equivalent"
    return {
        "status": status,
        "differences": differences,
        "unresolved": unresolved,
        "equivalent_runs": matched_runs,
        "banners_removed": {"ref": ref_banners, "pred": pred_banners},
        "ref_tokens": [_token_public(token) for token in ref_tokens],
        "pred_tokens": [_token_public(token) for token in pred_tokens],
    }


def _unresolved_reason(ref_tok: Token | None, pred_tok: Token | None) -> str:
    diagnostics = [
        token.diagnostic
        for token in (ref_tok, pred_tok)
        if token is not None and token.diagnostic
    ]
    if "ambiguous_fraction_boundaries" in diagnostics:
        return "ambiguous_fraction_boundaries"
    if "unsupported_syntax" in diagnostics:
        return "unsupported_syntax"
    if ref_tok is not None and ref_tok.unresolved and (
        pred_tok is None or not pred_tok.unresolved
    ):
        return "reference_parse_error"
    if pred_tok is not None and pred_tok.unresolved and (
        ref_tok is None or not ref_tok.unresolved
    ):
        return "ocr_parse_error"
    if ref_tok is not None and pred_tok is not None and ref_tok.unresolved and pred_tok.unresolved:
        return "reference_parse_error"
    return "alignment_error"


def _peel_long_runs(
    ref: list[Token], pred: list[Token]
) -> tuple[int, list[Token], list[Token]]:
    ref_left = list(ref)
    pred_left = list(pred)
    runs = 0
    while True:
        found = _longest_run(ref_left, pred_left)
        if found is None:
            return runs, ref_left, pred_left
        length, i, j = found
        del ref_left[i : i + length]
        del pred_left[j : j + length]
        runs += 1


def _longest_run(ref: list[Token], pred: list[Token]) -> tuple[int, int, int] | None:
    """Longest contiguous key run of length at least 2. Ties take the earliest."""
    n, m = len(ref), len(pred)
    if n < 2 or m < 2:
        return None
    if n * m > 400_000:
        return _longest_run_hashed(ref, pred)
    best: tuple[int, int, int] | None = None
    prev = [0] * (m + 1)
    for i in range(1, n + 1):
        cur = [0] * (m + 1)
        ref_key = ref[i - 1].key
        for j in range(1, m + 1):
            if ref_key == pred[j - 1].key:
                cur[j] = prev[j - 1] + 1
                length = cur[j]
                if length >= 2:
                    start_i = i - length
                    start_j = j - length
                    if best is None or length > best[0] or (
                        length == best[0] and (start_i, start_j) < (best[1], best[2])
                    ):
                        best = (length, start_i, start_j)
        prev = cur
    return best


def _longest_run_hashed(ref: list[Token], pred: list[Token]) -> tuple[int, int, int] | None:
    keys_r = [token.key for token in ref]
    keys_p = [token.key for token in pred]
    lo, hi = 2, min(len(ref), len(pred))
    best: tuple[int, int, int] | None = None
    while lo <= hi:
        mid = (lo + hi) // 2
        found = _find_run(keys_r, keys_p, mid)
        if found is None:
            hi = mid - 1
        else:
            best = (mid, found[0], found[1])
            lo = mid + 1
    return best


def _find_run(keys_r: list[tuple], keys_p: list[tuple], length: int) -> tuple[int, int] | None:
    if length > len(keys_p) or length > len(keys_r):
        return None
    windows: dict[tuple, int] = {}
    for j in range(len(keys_p) - length + 1):
        window = tuple(keys_p[j : j + length])
        windows.setdefault(window, j)
    for i in range(len(keys_r) - length + 1):
        window = tuple(keys_r[i : i + length])
        j = windows.get(window)
        if j is not None:
            return i, j
    return None


def _token_public(token: Token | None) -> dict | None:
    if token is None:
        return None
    payload = {
        "kind": token.kind,
        "raw": token.raw,
        "start": token.start,
        "end": token.end,
        "struck": token.struck,
        "key": _jsonable(token.key),
    }
    if token.diagnostic:
        payload["diagnostic"] = token.diagnostic
    if token.recovery:
        payload["recovery"] = token.recovery
    return payload


def _jsonable(value):
    if isinstance(value, tuple):
        return [_jsonable(item) for item in value]
    return value


def _q_sort(q: str) -> tuple:
    if q.isdigit():
        return (0, int(q), q)
    return (1, 0, q)


def _strike_ranges(text: str) -> list[tuple[int, int]]:
    ranges: list[tuple[int, int]] = []
    stack: list[int] = []
    i = 0
    while i < len(text):
        if text.startswith(_STRIKE_OPEN, i):
            stack.append(i + len(_STRIKE_OPEN))
            i += len(_STRIKE_OPEN)
            continue
        if text.startswith(_STRIKE_CLOSE, i):
            if stack:
                ranges.append((stack.pop(), i))
            i += len(_STRIKE_CLOSE)
            continue
        i += 1
    return ranges


def _overlaps(start: int, end: int, ranges: list[tuple[int, int]]) -> bool:
    return any(start < stop and end > begin for begin, stop in ranges)


def _heading_tokens(
    body: str, offset: int, ranges: list[tuple[int, int]]
) -> list[Token] | None:
    stripped = body.strip()
    matched = _HEADING_RE.match(stripped)
    if not matched:
        return None
    lead = len(body) - len(body.lstrip())
    tokens: list[Token] = []
    cursor = offset + lead
    again = matched.group("again")
    if again:
        again_at = stripped.lower().find(again.lower())
        start = cursor + again_at
        end = start + len(again)
        tokens.append(
            Token(
                "word",
                ("word", "again", _overlaps(start, end, ranges)),
                body[lead + again_at : lead + again_at + len(again)],
                start,
                end,
                _overlaps(start, end, ranges),
            )
        )
    abbr = matched.group("abbr")
    abbr_at = stripped.lower().rfind(abbr.lower())
    start = cursor + abbr_at
    end = start + len(abbr)
    name = "dbs" if abbr.lower().startswith("d") else "sbs"
    tokens.append(
        Token(
            "heading",
            ("heading", name, False),
            body[lead + abbr_at : lead + abbr_at + len(abbr)],
            start,
            end,
            False,
        )
    )
    return tokens


@dataclass
class _Item:
    kind: str  # atom, weak, tight, slash
    tokens: list[Token]
    sign: Token | None = None


class _Parser:
    def __init__(self, text: str, ranges: list[tuple[int, int]], base: int = 0):
        self.text = text
        self.n = len(text)
        self.i = 0
        self.ranges = ranges
        self.base = base
        self.pending_recovery: str | None = None

    def parse_sequence(self, stop: str) -> list[Token]:
        items: list[_Item] = []
        while self.i < self.n:
            self._skip()
            if self.i >= self.n:
                break
            ch = self.text[self.i]
            if stop and ch in stop:
                break
            if ch == "/" and not self.text.startswith("\\", self.i):
                items.append(_Item("slash", [], self._sign("/")))
                continue
            if ch in _WEAK_SIGNS:
                items.append(_Item("weak", [], self._sign(ch)))
                continue
            if ch in _TIGHT_SIGNS:
                script_recovery = self._script_recovery(ch)
                items.append(_Item("tight", [], self._sign(ch)))
                self.pending_recovery = script_recovery
                continue
            if ch in "·×":
                name = "cdot" if ch == "·" else "times"
                items.append(_Item("tight", [], self._sign_raw(name, ch)))
                continue
            atom = self._parse_atom()
            if atom is None:
                self.i += 1
                continue
            items.append(atom)
        return _fold_slash(items)

    def _parse_atom(self) -> _Item | None:
        self._skip()
        if self.i >= self.n:
            return None
        if self.text.startswith("\\frac", self.i):
            token = self._parse_frac()
            return _Item("atom", [token])
        if self.text.startswith("\\", self.i):
            return self._parse_command()
        ch = self.text[self.i]
        if ch in "([{":
            closer = {"(": ")", "[": "]", "{": "}"}[ch]
            self.i += 1
            inner = self.parse_sequence(stop=closer)
            if self.i < self.n and self.text[self.i] == closer:
                self.i += 1
            return _Item("atom", inner)
        if ch.isdigit():
            return _Item("atom", [self._number()])
        if ch.isalpha():
            return _Item("atom", [self._word()])
        return None

    def _parse_frac(self) -> Token:
        start = self.i
        self.i += len("\\frac")
        numerator, num_diag = self._parse_tex_arg()
        denominator, den_diag = self._parse_tex_arg()
        end = self.i
        diagnostic = num_diag or den_diag
        if diagnostic or numerator is None or denominator is None:
            return self._unresolved(
                start,
                end,
                diagnostic or "unsupported_syntax",
            )
        return _fraction(numerator, denominator, self.text[start:end], self.base + start, self.base + end)

    def _parse_tex_arg(self) -> tuple[list[Token] | None, str | None]:
        self._skip()
        if self.i >= self.n:
            return None, "unsupported_syntax"
        if self.text[self.i] == "{":
            self.i += 1
            tokens = self.parse_sequence(stop="}")
            if self.i >= self.n or self.text[self.i] != "}":
                return None, "ambiguous_fraction_boundaries"
            self.i += 1
            if tokens is None:
                return None, "ambiguous_fraction_boundaries"
            return tokens, None
        if self.text[self.i] in _WEAK_SIGNS or self.text[self.i] in _TIGHT_SIGNS or self.text[self.i] in "/)]}":
            return None, "unsupported_syntax"
        # An unbraced TeX argument is one token: one digit, one letter, or one command.
        # \frac12 is 1 over 2, not the number 12.
        ch = self.text[self.i]
        if ch.isdigit() or ch.isalpha():
            start = self.i
            self.i += 1
            raw = self.text[start:self.i]
            if ch.isdigit():
                token = self._made("number", ("number", raw), raw, start, self.i)
            else:
                token = self._made_word(raw.casefold(), raw, start, self.i)
            return [token], None
        atom = self._parse_atom()
        if atom is None:
            return None, "unsupported_syntax"
        return atom.tokens, None

    def _parse_command(self) -> _Item | None:
        start = self.i
        self.i += 1
        name_start = self.i
        while self.i < self.n and self.text[self.i].isalpha():
            self.i += 1
        name = self.text[name_start : self.i]
        if not name:
            return None
        lowered = name.lower()
        if lowered in _SKIP_COMMANDS:
            self._skip_delimiter()
            return _Item("atom", [])
        if lowered == "cdot":
            return _Item("tight", [], self._made_sign("cdot", start, self.i))
        if lowered == "times":
            return _Item("tight", [], self._made_sign("times", start, self.i))
        if lowered in _TEXT_COMMANDS and self.i < self.n and self.text[self.i] == "{":
            self.i += 1
            inner = self.parse_sequence(stop="}")
            if self.i < self.n and self.text[self.i] == "}":
                self.i += 1
            return _Item("atom", inner)
        if lowered == "sqrt":
            word = self._made_word("sqrt", self.text[start : self.i], start, self.i)
            if self.i < self.n and self.text[self.i] == "[":
                self.i += 1
                self.parse_sequence(stop="]")
                if self.i < self.n and self.text[self.i] == "]":
                    self.i += 1
            return _Item("atom", [word])
        return _Item("atom", [self._made_word(lowered, self.text[start : self.i], start, self.i)])

    def _number(self) -> Token:
        start = self.i
        thousands = re.match(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?", self.text[self.i :])
        if thousands:
            raw = thousands.group(0)
        else:
            plain = re.match(r"\d+(?:\.\d+)?", self.text[self.i :])
            raw = plain.group(0) if plain else self.text[self.i]
        self.i = start + len(raw)
        normalized = raw.replace(",", "")
        return self._made(
            "number",
            ("number", normalized),
            raw,
            start,
            self.i,
        )

    def _word(self) -> Token:
        start = self.i
        while self.i < self.n and self.text[self.i].isalpha():
            self.i += 1
        raw = self.text[start : self.i]
        return self._made_word(raw.casefold(), raw, start, self.i)

    def _sign(self, ch: str) -> Token:
        start = self.i
        self.i += 1
        return self._made_sign(ch, start, self.i)

    def _sign_raw(self, name: str, ch: str) -> Token:
        start = self.i
        self.i += 1
        return self._made("sign", ("sign", name), ch, start, self.i)

    def _script_recovery(self, ch: str) -> str | None:
        if ch not in "^_":
            return None
        j = self.i + 1
        while j < self.n and self.text[j].isspace():
            j += 1
        if self.text.startswith(_STRIKE_OPEN, j):
            return "struck_script_without_braces"
        return None

    def _made_word(self, folded: str, raw: str, start: int, end: int) -> Token:
        return self._made("word", ("word", folded), raw, start, end)

    def _made_sign(self, name: str, start: int, end: int) -> Token:
        return self._made("sign", ("sign", name), self.text[start:end], start, end)

    def _made(self, kind: str, key_head: tuple, raw: str, start: int, end: int) -> Token:
        struck = _overlaps(self.base + start, self.base + end, self.ranges)
        recovery = self.pending_recovery
        self.pending_recovery = None
        key = key_head + (struck,)
        return Token(
            kind,
            key,
            raw,
            self.base + start,
            self.base + end,
            struck,
            recovery=recovery,
        )

    def _unresolved(self, start: int, end: int, diagnostic: str) -> Token:
        if end < start:
            end = start
        raw = self.text[start:end]
        return Token(
            "unresolved",
            ("unresolved", diagnostic, raw, self.base + start),
            raw,
            self.base + start,
            self.base + end,
            False,
            diagnostic=diagnostic,
        )

    def _skip(self) -> None:
        while self.i < self.n:
            if self.text.startswith(_STRIKE_OPEN, self.i):
                self.i += len(_STRIKE_OPEN)
                if self.pending_recovery is None:
                    pass
                continue
            if self.text.startswith(_STRIKE_CLOSE, self.i):
                self.i += len(_STRIKE_CLOSE)
                continue
            ch = self.text[self.i]
            if ch == "{":
                return
            if ch.isspace() or ch in ".,;:!?&":
                self.i += 1
                continue
            if self.text.startswith("\\\\", self.i):
                self.i += 2
                continue
            if self.text.startswith("\\,", self.i) or self.text.startswith("\\;", self.i) or self.text.startswith("\\ ", self.i) or self.text.startswith("\\!", self.i):
                self.i += 2
                continue
            return

    def _skip_delimiter(self) -> None:
        self._skip()
        if self.i < self.n and self.text[self.i] in "()[]|.":
            self.i += 1


def _fold_slash(items: list[_Item]) -> list[Token]:
    stretches: list[list[_Item]] = [[]]
    weaks: list[Token] = []
    for item in items:
        if item.kind == "weak" and item.sign is not None:
            stretches.append([])
            weaks.append(item.sign)
        else:
            stretches[-1].append(item)
    tokens: list[Token] = []
    for index, stretch in enumerate(stretches):
        tokens.extend(_fold_stretch(stretch))
        if index < len(weaks):
            tokens.append(weaks[index])
    return tokens


def _fold_stretch(stretch: list[_Item]) -> list[Token]:
    """Fold ``/`` so each side is one primary, not the rest of the line.

    The denominator is the next atom plus its superscript or subscript.
    The numerator is the juxtaposed atoms before the slash, and it stops
    before an earlier fraction so ``3\\pi/4 dy/dx`` stays two fractions.
    ``a/b/c`` stays left-associative. ``+``, ``-``, and ``=`` are already
    outside this stretch.
    """
    items = list(stretch)
    index = 0
    while index < len(items):
        if items[index].kind != "slash":
            index += 1
            continue
        right, right_end = _slash_right(items, index + 1)
        left_start = _slash_left_start(items, index)
        if right is None or left_start is None:
            index += 1
            continue
        left = items[left_start:index]
        left_tokens = _flatten(left)
        right_tokens = _flatten(right)
        if not left_tokens or not right_tokens:
            index += 1
            continue
        left_raw = " ".join(token.raw for token in left_tokens)
        right_raw = " ".join(token.raw for token in right_tokens)
        fraction = _fraction(
            left_tokens,
            right_tokens,
            f"{left_raw}/{right_raw}",
            left_tokens[0].start,
            right_tokens[-1].end,
        )
        items = items[:left_start] + [_Item("atom", [fraction])] + items[right_end:]
        index = left_start + 1
    return _flatten(items)


def _slash_right(items: list[_Item], start: int) -> tuple[list[_Item] | None, int]:
    if start >= len(items) or items[start].kind != "atom":
        return None, start
    end = start + 1
    while end < len(items) and items[end].kind == "tight":
        if end + 1 < len(items) and items[end + 1].kind == "atom":
            end += 2
            continue
        break
    return items[start:end], end


def _slash_left_start(items: list[_Item], slash_at: int) -> int | None:
    index = slash_at - 1
    while index >= 0 and items[index].kind == "tight":
        index -= 1
    if index < 0 or items[index].kind != "atom":
        return None
    start = index
    while start > 0:
        previous = items[start - 1]
        if previous.kind == "tight":
            start -= 1
            continue
        if previous.kind != "atom":
            break
        if _item_is_fraction(previous):
            break
        start -= 1
    return start


def _item_is_fraction(item: _Item) -> bool:
    return len(item.tokens) == 1 and item.tokens[0].kind == "fraction"


def _flatten(items: list[_Item]) -> list[Token]:
    tokens: list[Token] = []
    for item in items:
        if item.kind == "atom":
            tokens.extend(item.tokens)
        elif item.sign is not None:
            tokens.append(item.sign)
    return tokens


def _fraction(
    numerator: list[Token],
    denominator: list[Token],
    raw: str,
    start: int,
    end: int,
) -> Token:
    struck = bool(numerator or denominator) and all(
        token.struck for token in numerator + denominator
    )
    key = (
        "fraction",
        tuple(token.key for token in numerator),
        tuple(token.key for token in denominator),
        struck,
    )
    return Token(
        "fraction",
        key,
        raw,
        start,
        end,
        struck,
        numerator=tuple(numerator),
        denominator=tuple(denominator),
    )


def _legacy_fold_fracs(s: str) -> str:
    out: list[str] = []
    i = 0
    while True:
        j = s.find(r"\frac", i)
        if j < 0:
            out.append(s[i:])
            break
        out.append(s[i:j])
        k = j + 5
        groups: list[str] = []
        ok = True
        for _ in range(2):
            while k < len(s) and s[k].isspace():
                k += 1
            if k >= len(s) or s[k] != "{":
                ok = False
                break
            depth = 0
            start = k
            while k < len(s):
                if s[k] == "{":
                    depth += 1
                elif s[k] == "}":
                    depth -= 1
                    if depth == 0:
                        k += 1
                        break
                k += 1
            else:
                ok = False
                break
            groups.append(s[start + 1 : k - 1])
        if not ok or len(groups) < 2:
            out.append(s[j : j + 5])
            i = j + 5
            continue
        num = " ".join(_legacy_plain(_legacy_fold_fracs(groups[0])))
        den = " ".join(_legacy_plain(_legacy_fold_fracs(groups[1])))
        out.append(f" ⟦{num} OVER {den}⟧ ")
        i = k
    return "".join(out)


def _legacy_plain(s: str) -> list[str]:
    s = s.replace(r"\left", " ").replace(r"\right", " ")
    s = s.replace(r"\cdot", " ").replace(r"\quad", " ").replace(r"\qquad", " ")
    s = re.sub(r"\\text\{([^{}]*)\}", r" \1 ", s)
    s = re.sub(r"\\[a-zA-Z]+", lambda match: " " + match.group(0)[1:] + " ", s)
    s = s.replace("{", " ").replace("}", " ")
    s = re.sub(r"(\d+)\s*/\s*(\d+)", r" ⟦\1 OVER \2⟧ ", s)
    raw = re.findall(r"⟦[^⟧]+⟧|\d{1,3}(?:,\d{3})+|\d+|[A-Za-z]+|[+\-*/=<>^]", s)
    tokens: list[str] = []
    for tok in raw:
        if tok.startswith("⟦"):
            tokens.append(tok.replace("⟦", "").replace("⟧", "").strip())
        elif re.fullmatch(r"\d{1,3}(?:,\d{3})+|\d+", tok):
            tokens.append(tok.replace(",", ""))
        else:
            tokens.append(tok.lower())
    return tokens
