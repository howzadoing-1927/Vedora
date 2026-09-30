"""Score normalized ground-truth / pipeline OCR pairs.

Sheet and question CER use written ``[TEXT]`` only. ``[DIAGRAM]`` prose is
not a character comparison: the same figure can be described in different
words. Figures are scored by presence plus the numbers and named letters
inside the description.

``q=?`` and questions present on only one side are attribution misses, not a
CER against an empty string.

One sheet (Board Topper) is long enough that a single alignment matrix does
not fit. That sheet's rate is still the full-string distance. Its region list
comes from ``score_pair`` on each ``File N:`` page.
"""

from __future__ import annotations

import re
from collections import Counter, defaultdict

from eval.metrics import canonicalize, character_error_rate, levenshtein
from eval.ocr_errors.report import score_pair

# Amit Worse is about 26M cells and still fits. The full Board sheet is ~580M.
_MAX_CELLS = 40_000_000

_BLOCK_RE = re.compile(
    r"\[(TEXT|DIAGRAM) q=([^\]]+)\](.*?)\[/\1\]",
    re.DOTALL,
)
_DIAGRAM_BLOCK_RE = re.compile(
    r"\[DIAGRAM q=[^\]]+\].*?\[/DIAGRAM\]",
    re.DOTALL,
)
_PAGE_RE = re.compile(r"(?=^File \d+:)", re.MULTILINE)
_NUMBER_RE = re.compile(r"\d{1,3}(?:,\d{3})+|\d+")
# "point L", "points L, M, and P", "labels A, B, C". Not the "A" in "A horizontal".
_NAMED_LETTER_RE = re.compile(
    r"\b(?:points?|labels?|vertices|vertex|letters?)\s+"
    r"([A-Z](?:\s*,\s*[A-Z])*(?:\s*,?\s*and\s+[A-Z])?)",
    re.IGNORECASE,
)


def extract_blocks(text: str) -> list[dict]:
    """Return TEXT/DIAGRAM blocks in order. File banners stay outside the body."""
    blocks = []
    for match in _BLOCK_RE.finditer(text or ""):
        blocks.append(
            {
                "kind": match.group(1),
                "q": match.group(2).strip(),
                "body": match.group(3).strip("\n"),
            }
        )
    return blocks


def strip_diagrams(text: str) -> str:
    """Remove diagram blocks, tags included, so their wording cannot affect CER."""
    return _DIAGRAM_BLOCK_RE.sub("", text or "")


def _text_blocks(blocks: list[dict]) -> list[dict]:
    return [block for block in blocks if block["kind"] == "TEXT"]


def _question_text(blocks: list[dict], q: str) -> str:
    return "\n".join(
        block["body"] for block in blocks if block["kind"] == "TEXT" and block["q"] == q
    )


def _question_chars(blocks: list[dict], q: str) -> int:
    return sum(
        len(block["body"]) for block in blocks if block["kind"] == "TEXT" and block["q"] == q
    )


def _q_sort_key(q: str) -> tuple:
    if q.isdigit():
        return (0, int(q), q)
    return (1, 0, q)


def question_pairs(ref: str, pred: str) -> tuple[list[dict], list[dict]]:
    """Pair blocks that share a real question number. Everything else is a miss.

    A miss is ``q=?``, or a number that only one side used. Those are not scored.
    """
    ref_blocks = _text_blocks(extract_blocks(ref))
    pred_blocks = _text_blocks(extract_blocks(pred))
    ref_qs = {block["q"] for block in ref_blocks if block["q"] != "?"}
    pred_qs = {block["q"] for block in pred_blocks if block["q"] != "?"}

    paired: list[dict] = []
    misses: list[dict] = []
    for q in sorted(ref_qs | pred_qs, key=_q_sort_key):
        in_ref = q in ref_qs
        in_pred = q in pred_qs
        if in_ref and in_pred:
            paired.append(
                {
                    "q": q,
                    "ref": _question_text(ref_blocks, q),
                    "pred": _question_text(pred_blocks, q),
                }
            )
            continue
        side = "ref" if in_ref else "pred"
        source = ref_blocks if in_ref else pred_blocks
        misses.append(
            {
                "q": q,
                "side": side,
                "reason": "missing_on_pred" if in_ref else "missing_on_ref",
                "blocks": sum(1 for block in source if block["q"] == q),
                "chars": _question_chars(source, q),
            }
        )

    for side, blocks in (("ref", ref_blocks), ("pred", pred_blocks)):
        for block in blocks:
            if block["q"] != "?":
                continue
            misses.append(
                {
                    "q": "?",
                    "side": side,
                    "reason": "unattributed",
                    "kind": block["kind"],
                    "blocks": 1,
                    "chars": len(block["body"]),
                }
            )
    return paired, misses


def number_tokens(text: str) -> list[str]:
    """Numbers in reading order. ``7,000`` and ``7000`` are the same token."""
    return [match.replace(",", "") for match in _NUMBER_RE.findall(text or "")]


def named_letters(text: str) -> list[str]:
    """Vertex-style letters named by the description, in order, without duplicates."""
    seen: list[str] = []
    for match in _NAMED_LETTER_RE.finditer(text or ""):
        for letter in re.findall(r"[A-Z]", match.group(1)):
            if letter not in seen:
                seen.append(letter)
    return seen


def _inventory_diff(ref_items: list[str], pred_items: list[str], *, multiset: bool) -> dict:
    if multiset:
        ref_counts = Counter(ref_items)
        pred_counts = Counter(pred_items)
    else:
        ref_counts = Counter(dict.fromkeys(ref_items, 1))
        pred_counts = Counter(dict.fromkeys(pred_items, 1))
    keys = sorted(set(ref_counts) | set(pred_counts), key=lambda item: (len(item), item))
    ref_only: list[str] = []
    pred_only: list[str] = []
    both: list[str] = []
    for key in keys:
        shared = min(ref_counts[key], pred_counts[key])
        both.extend([key] * shared)
        if ref_counts[key] > shared:
            ref_only.extend([key] * (ref_counts[key] - shared))
        if pred_counts[key] > shared:
            pred_only.extend([key] * (pred_counts[key] - shared))
    return {"refOnly": ref_only, "predOnly": pred_only, "both": both}


def _diagram_groups(text: str) -> dict[str, list[str]]:
    grouped: dict[str, list[str]] = defaultdict(list)
    for block in extract_blocks(text):
        if block["kind"] == "DIAGRAM":
            grouped[block["q"]].append(block["body"])
    return grouped


def _diagram_row(q: str, index: int, presence: str, ref_body: str, pred_body: str) -> dict:
    return {
        "q": q,
        "index": index,
        "presence": presence,
        "numbers": _inventory_diff(number_tokens(ref_body), number_tokens(pred_body), multiset=True),
        "letters": _inventory_diff(named_letters(ref_body), named_letters(pred_body), multiset=False),
    }


def diagram_pairs(ref: str, pred: str) -> list[dict]:
    """Pair figures by question and by order. Wording is not compared."""
    ref_groups = _diagram_groups(ref)
    pred_groups = _diagram_groups(pred)
    rows: list[dict] = []
    for q in sorted(set(ref_groups) | set(pred_groups), key=_q_sort_key):
        ref_bodies = ref_groups.get(q, [])
        pred_bodies = pred_groups.get(q, [])
        for index in range(max(len(ref_bodies), len(pred_bodies))):
            ref_body = ref_bodies[index] if index < len(ref_bodies) else ""
            pred_body = pred_bodies[index] if index < len(pred_bodies) else ""
            if ref_body and pred_body:
                presence = "matched"
            elif ref_body:
                presence = "missing_on_pred"
            else:
                presence = "missing_on_ref"
            rows.append(_diagram_row(q, index, presence, ref_body, pred_body))
    return rows


def diagram_rollup(sheets: list[dict]) -> dict:
    """Matched figures, missing figures, and inventory mismatches among matches."""
    matched = missing = disagreements = 0
    for sheet in sheets:
        for row in sheet.get("diagrams") or []:
            if row["presence"] != "matched":
                missing += 1
                continue
            matched += 1
            numbers = row["numbers"]
            letters = row["letters"]
            if numbers["refOnly"] or numbers["predOnly"] or letters["refOnly"] or letters["predOnly"]:
                disagreements += 1
    return {
        "matched": matched,
        "missing": missing,
        "inventoryDisagreements": disagreements,
    }


def split_pages(text: str) -> list[str]:
    """Split on ``File N:`` banners. A sheet with no banner is one page."""
    parts = [part.strip("\n") for part in _PAGE_RE.split(text or "") if part.strip()]
    return parts or [text or ""]


def _score_full(ref: str, pred: str) -> dict:
    scored = score_pair(ref, pred)
    scored["alignment"] = "full"
    return scored


def _score_per_page(ref: str, pred: str) -> dict:
    """Exact sheet distance, with regions from per-page ``score_pair`` calls."""
    ref_pages = split_pages(ref)
    pred_pages = split_pages(pred)
    if len(ref_pages) != len(pred_pages) or len(ref_pages) < 2:
        return _score_full(ref, pred)

    regions: list[dict] = []
    mass: dict[str, int] = defaultdict(int)
    for index, (ref_page, pred_page) in enumerate(zip(ref_pages, pred_pages), start=1):
        page = score_pair(ref_page, pred_page)
        for region in page["regions"]:
            regions.append({**region, "page": index})
        for category, size in page["category_mass"].items():
            mass[category] += size

    canonical_ref = canonicalize(ref)
    distance = levenshtein(canonical_ref, canonicalize(pred))
    ref_chars = len(canonical_ref)
    return {
        "raw_cer": character_error_rate(ref, pred, canonical=False),
        "canonical_cer": distance / max(ref_chars, 1),
        "edit_distance": distance,
        "ref_chars": ref_chars,
        "category_mass": dict(mass),
        "categories": sorted(mass),
        "regions": regions,
        "alignment": "per-page",
        "pageRegionEdits": sum(region["size"] for region in regions),
    }


def score_text(ref: str, pred: str, *, max_cells: int = _MAX_CELLS) -> dict:
    """``score_pair`` on the whole text, or per page when the matrix will not fit."""
    if len(ref) * len(pred) <= max_cells:
        return _score_full(ref, pred)
    return _score_per_page(ref, pred)


def _compact_question(q: str, scored: dict) -> dict:
    regions = sorted(scored["regions"], key=lambda region: -region["size"])
    return {
        "q": q,
        "canonicalCer": scored["canonical_cer"],
        "editDistance": scored["edit_distance"],
        "refChars": scored["ref_chars"],
        "categoryMass": scored["category_mass"],
        "largestRegions": regions[:5],
    }


def _diagram_attribution_misses(ref: str, pred: str) -> list[dict]:
    """``q=?`` figures stay out of CER and are recorded as unattributed."""
    misses = []
    for side, text in (("ref", ref), ("pred", pred)):
        for block in extract_blocks(text):
            if block["kind"] != "DIAGRAM" or block["q"] != "?":
                continue
            misses.append(
                {
                    "q": "?",
                    "side": side,
                    "reason": "unattributed",
                    "kind": "DIAGRAM",
                    "blocks": 1,
                    "chars": len(block["body"]),
                }
            )
    return misses


def score_sheet(ref: str, pred: str, *, max_cells: int = _MAX_CELLS) -> dict:
    """Sheet score plus per-question rows, diagram inventory, and attribution misses.

    Diagram prose is removed before the character score.
    """
    sheet = score_text(strip_diagrams(ref), strip_diagrams(pred), max_cells=max_cells)
    paired, misses = question_pairs(ref, pred)
    misses.extend(_diagram_attribution_misses(ref, pred))
    questions = [
        _compact_question(item["q"], score_text(item["ref"], item["pred"], max_cells=max_cells))
        for item in paired
    ]
    return {
        "canonicalCer": sheet["canonical_cer"],
        "rawCer": sheet["raw_cer"],
        "editDistance": sheet["edit_distance"],
        "refChars": sheet["ref_chars"],
        "alignment": sheet["alignment"],
        "pageRegionEdits": sheet.get("pageRegionEdits"),
        "categoryMass": sheet["category_mass"],
        "regions": sheet["regions"],
        "questions": questions,
        "diagrams": diagram_pairs(ref, pred),
        "attributionMisses": misses,
    }


def rollup(sheets: list[dict]) -> dict:
    """Macro is the mean of sheet CERs. Micro is total edits over total ref chars."""
    if not sheets:
        return {
            "sheets": 0,
            "macroCer": 0.0,
            "microCer": 0.0,
            "editDistance": 0,
            "refChars": 0,
            "categoryMass": {},
        }
    edits = sum(sheet["editDistance"] for sheet in sheets)
    chars = sum(sheet["refChars"] for sheet in sheets)
    mass: dict[str, int] = defaultdict(int)
    for sheet in sheets:
        for category, size in sheet["categoryMass"].items():
            mass[category] += size
    return {
        "sheets": len(sheets),
        "macroCer": sum(sheet["canonicalCer"] for sheet in sheets) / len(sheets),
        "microCer": edits / max(chars, 1),
        "editDistance": edits,
        "refChars": chars,
        "categoryMass": dict(mass),
    }


def largest_regions(sheet: dict, limit: int = 5) -> list[dict]:
    regions = sorted(sheet["regions"], key=lambda region: -region["size"])
    return regions[:limit]
