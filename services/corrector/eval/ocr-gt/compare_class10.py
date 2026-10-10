#!/usr/bin/env python3
"""List Class 10 text that differs from the ground truth, plus Sol diagrams.

No score. Diagram wording is quoted, not compared.

    PYTHONPATH=. python3 eval/ocr-gt/compare_class10.py
"""

from __future__ import annotations

import re
from difflib import SequenceMatcher
from pathlib import Path

HERE = Path(__file__).resolve().parent
GT = HERE / "pairs" / "board-topper" / "Class 10 Student Answer" / "ref.readable.md"
MINI = HERE / "raw-ocr-mini-finish" / "board-topper" / "Class 10 Student Answer+OCR.md"
SOL = HERE / "sol-class10" / "Class10.md"
OUT = HERE / "sol-class10" / "differences.md"

_OPEN = re.compile(r"\[(TEXT|DIAGRAM) q=([^\]]+)\]")
_CLOSE = re.compile(r"\[/(TEXT|DIAGRAM)\]")
_FILE = re.compile(r"^File (\d+):.*$", re.M)


def body(text: str) -> str:
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    for index, line in enumerate(lines):
        if line.strip() == "---":
            return "\n".join(lines[index + 1 :]).lstrip("\n")
    return text


def blocks(text: str) -> list[dict]:
    """TEXT and DIAGRAM spans, including a block left unclosed."""
    found: list[dict] = []
    page = "?"
    current: dict | None = None

    def close_at(end: int) -> None:
        nonlocal current
        if current is None:
            return
        current["body"] = text[current["start"] : end].strip("\n")
        current["end"] = end
        found.append(current)
        current = None

    cursor = 0
    while cursor < len(text):
        file_at = text.find("\nFile ", cursor)
        if text.startswith("File ", cursor):
            file_at = cursor - 1 if cursor else 0
        open_match = _OPEN.search(text, cursor)
        close_match = _CLOSE.search(text, cursor)
        candidates = []
        if open_match:
            candidates.append((open_match.start(), "open", open_match))
        if close_match:
            candidates.append((close_match.start(), "close", close_match))
        line_start = text.rfind("\n", 0, cursor) + 1
        file_match = _FILE.match(text, line_start)
        next_file = _FILE.search(text, cursor + 1)
        next_cut = min((item[0] for item in candidates), default=None)
        if next_file and (next_cut is None or next_file.start() < next_cut):
            if current is not None:
                close_at(next_file.start())
            page_line = next_file.group(1)
            page = page_line
            cursor = next_file.end()
            continue
        if file_match and cursor == line_start:
            page = file_match.group(1)
            cursor = file_match.end()
            continue
        if not candidates:
            break
        kind_at, kind, match = min(candidates, key=lambda item: item[0])
        if kind == "close":
            close_at(kind_at)
            cursor = match.end()
            continue
        if current is not None:
            close_at(kind_at)
        current = {
            "kind": match.group(1),
            "q": match.group(2).strip(),
            "page": page,
            "start": match.end(),
        }
        cursor = match.end()
    if current is not None:
        close_at(len(text))
    return _attach_orphans(text, found)


def _attach_orphans(text: str, found: list[dict]) -> list[dict]:
    """Keep writing that was left outside a tag on the question before it."""
    spans = sorted((item["start"], item["end"]) for item in found)
    cursor = 0
    orphans: list[tuple[int, int]] = []
    for start, end in spans:
        if start > cursor:
            orphans.append((cursor, start))
        cursor = max(cursor, end)
    if cursor < len(text):
        orphans.append((cursor, len(text)))
    for start, end in orphans:
        chunk = text[start:end]
        cleaned = re.sub(r"\[/?(?:TEXT|DIAGRAM)(?: q=[^\]]+)?\]", "", chunk)
        cleaned = _FILE.sub("", cleaned).strip()
        if not cleaned:
            continue
        pages = list(_FILE.finditer(text[:start]))
        page = pages[-1].group(1) if pages else "?"
        previous = None
        for item in found:
            if item["start"] <= start and item["kind"] == "TEXT" and item["page"] == page:
                previous = item
        if previous is None:
            found.append({"kind": "TEXT", "q": "?", "page": page, "body": cleaned, "start": start, "end": end})
        else:
            previous["body"] = (previous["body"].rstrip() + "\n" + cleaned).strip()
    return found


def norm(text: str) -> str:
    """Fold equivalent symbol spellings so Δ and \\Delta are one reading."""
    value = text.replace("[UNSTRIKE]", "[ENDSTRIKE]").replace("[/STRIKE]", "[ENDSTRIKE]")
    value = value.replace("[/ENDSTRIKE]", "[ENDSTRIKE]")
    value = re.sub(r"\\\(|\\\)|\\\[|\\\]", " ", value)
    value = value.replace("$", "")
    value = re.sub(r"\\(?:triangle|Delta)", "Δ", value)
    value = value.replace("∆", "Δ")
    value = value.replace(r"\angle", "∠")
    value = value.replace(r"\parallel", "||")
    value = value.replace("∥", "||")
    value = value.replace(r"\times", "×")
    value = value.replace(r"\cdot", "·")
    value = value.replace(r"\geq", "≥").replace(r"\leq", "≤")
    value = value.replace(r"\neq", "≠").replace(r"\ne", "≠")
    for index, char in enumerate("①②③④⑤⑥⑦⑧⑨⑩", start=1):
        value = value.replace(char, f"({index})")
    value = re.sub(r"\\(?:quad|qquad|,|;|!)", " ", value)
    value = re.sub(r"\\begin\{[^}]+\}|\\end\{[^}]+\}", " ", value)
    value = value.replace("\\\\", " ").replace("&", " ")
    value = re.sub(r"\\(?:mathrm|text)\{([^{}]*)\}", r" \1 ", value)
    value = value.replace(r"^\circ", "°").replace(r"\circ", "°")
    value = re.sub(r"(?<=[A-Za-z0-9])(?=[Δ∠°×·≠≤≥|])", " ", value)
    value = re.sub(r"(?<=[Δ∠°×·≠≤≥|])(?=[A-Za-z0-9])", " ", value)
    value = value.replace("\u2212", "-").replace("—", " — ")
    value = re.sub(r"\s*,\s*", ", ", value)
    value = re.sub(r"\s*([=+\-])\s*", r" \1 ", value)
    value = re.sub(r"\s+", " ", value)
    return value.strip()


def _phrase(words: list[str]) -> str:
    text = " ".join(words).strip()
    if len(text) > 240:
        return text[:240] + "…"
    return text or "(nothing)"


def hunks(ref: str, pred: str) -> list[str]:
    left = norm(ref).split()
    right = norm(pred).split()
    if left == right:
        return []
    rows: list[str] = []
    matcher = SequenceMatcher(a=left, b=right, autojunk=False)
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            continue
        gt = _phrase(left[i1:i2])
        other = _phrase(right[j1:j2])
        if tag == "delete":
            rows.append(f"- ground truth only: {gt}")
        elif tag == "insert":
            rows.append(f"- reading only: {other}")
        else:
            rows.append(f"- ground truth: {gt}")
            rows.append(f"- reading: {other}")
    return rows


def by_page_question(items: list[dict], kind: str) -> dict[tuple[str, str], list[dict]]:
    grouped: dict[tuple[str, str], list[dict]] = {}
    for item in items:
        if item["kind"] != kind:
            continue
        grouped.setdefault((item["page"], item["q"]), []).append(item)
    return grouped


def joined(parts: list[dict]) -> str:
    return "\n".join(part["body"] for part in parts)


def q_key(q: str) -> tuple:
    if q.isdigit():
        return (0, int(q), q)
    return (1, 0, q)


def main() -> None:
    gt_blocks = blocks(body(GT.read_text(encoding="utf-8")))
    mini_blocks = blocks(body(MINI.read_text(encoding="utf-8")))
    sol_blocks = blocks(SOL.read_text(encoding="utf-8"))
    gt_text = by_page_question(gt_blocks, "TEXT")
    mini_text = by_page_question(mini_blocks, "TEXT")
    sol_text = by_page_question(sol_blocks, "TEXT")
    keys = sorted(set(gt_text) | set(mini_text) | set(sol_text), key=lambda item: (int(item[0]) if item[0].isdigit() else 999, q_key(item[1])))

    lines = [
        "# Class 10 text differences",
        "",
        "Each block is one question on one page. Equivalent spellings of the same symbol are not listed.",
        "A block is omitted when the writing matches after spacing and those spellings are set aside.",
        "Pages 21 and 30 of the Sol reading were retried at low reasoning after a timeout.",
        "Diagram descriptions are quoted at the end and are not compared.",
        "",
    ]

    def side_hunks(gt: str, other: str, present: bool) -> list[str]:
        if not present and not gt:
            return []
        if not present:
            return ["- reading: (no text for this question on this page)"]
        if not gt:
            shown = norm(other)
            if len(shown) > 180:
                shown = shown[:180] + "…"
            return ["- ground truth: (no text for this question on this page)", f"- reading: {shown}"]
        return hunks(gt, other)

    for page, q in keys:
        gt = joined(gt_text.get((page, q), []))
        sol_hunks = side_hunks(gt, joined(sol_text.get((page, q), [])), (page, q) in sol_text)
        mini_hunks = side_hunks(gt, joined(mini_text.get((page, q), [])), (page, q) in mini_text)
        if not sol_hunks and not mini_hunks:
            continue
        lines.append(f"## Page {page}, question {q}")
        lines.append("")
        if sol_hunks:
            lines.append("### Sol")
            lines.append("")
            lines.extend(sol_hunks)
            lines.append("")
        if mini_hunks:
            lines.append("### Mini")
            lines.append("")
            lines.extend(mini_hunks)
            lines.append("")

    lines.append("# Sol diagram descriptions")
    lines.append("")
    diagrams = [item for item in sol_blocks if item["kind"] == "DIAGRAM"]
    if not diagrams:
        lines.append("Sol returned no diagram blocks.")
    for item in diagrams:
        lines.append(f"## Page {item['page']}, question {item['q']}")
        lines.append("")
        lines.append(item["body"].strip() or "(empty)")
        lines.append("")
    OUT.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")
    print(f"wrote {OUT} places {len(keys)} diagrams {len(diagrams)}")


if __name__ == "__main__":
    main()
