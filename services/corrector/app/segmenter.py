"""Geometry-anchored question segmentation from Azure Document Intelligence lines."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from statistics import median
from typing import Any

from app.azure_layout import LayoutDocumentResult, LayoutPageResult

# Matches "24." / "24)" and CBSE OR headers "24 (A)".
ANCHOR_RE = re.compile(r"^\s*(\d{1,2})(?:\s*[.)]|\s+(?=\())")
WORD_ANCHOR_RE = re.compile(r"^(\d{1,2})[.)]$")
OR_CHOICE_WORD_RE = re.compile(r"^\([A-Ea-e]\)$")
SECTION_HEADER_RE = re.compile(r"^\s*SECTION\s*[–\-]\s*([A-E])\b", re.IGNORECASE)
SECTION_MARKS_RE = re.compile(
    r"This section\s+(?:consists of|has)\s+(\d+)\s+.*?(\d+)\s+marks?",
    re.IGNORECASE,
)

# --- Hindi question-paper conventions (active only when language == "hi") ---
# UP Board / Hindi-medium papers print section headers as "खण्ड अ" / "खंड ब" /
# "भाग क", number descriptive questions as "प्रश्न 1." (often restarting at 1
# in each section), and print marks blurbs like "(20 × 1 = 20 अंक)".
_DEVANAGARI_DIGIT_TRANS = str.maketrans("०१२३४५६७८९", "0123456789")
_HI_ZERO_WIDTH_RE = re.compile(r"[\u200b\u200c\u200d]")
HI_SECTION_HEADER_RE = re.compile(
    r"^\s*[\"'“”‘’(\[]?\s*(?:खण्ड|खंड|भाग)\s*[–\-:.]?\s*([\u0905-\u0939A-Ea-e])"
)
HI_SECTION_MARKS_RE = re.compile(r"(\d+)\s*[×x*]\s*(\d+)\s*=\s*\d+\s*अंक")
HI_LINE_ANCHOR_RE = re.compile(r"^\s*(?:प्रश्न|प्र)\s*[.:–\-]?\s*(\d{1,2})\s*[.)]?")
_HI_SECTION_LABEL_MAP = {
    "अ": "A", "ब": "B", "स": "C", "द": "D",
    "क": "A", "ख": "B", "ग": "C", "घ": "D",
}
# Restarted numbering begins at 1; tolerate a missed first anchor or two.
HI_RESTART_MAX_START = 3


def _normalize_hi(text: str) -> str:
    """Strip zero-width joiners and map Devanagari digits so regexes match."""
    return _HI_ZERO_WIDTH_RE.sub("", text or "").translate(_DEVANAGARI_DIGIT_TRANS)
LEFT_BAND_PAD_IN = 0.5
MIN_ANCHORS = 3
SLIVER_SPAN_IN = 0.05
# Fraction of page width an anchor may sit at on pages with too few
# anchors to trust their own median (photos/teacher scans framed loosely).
SPARSE_PAGE_LEFT_FRACTION = 0.40


@dataclass
class Segment:
    number: int
    page_start: int
    page_end: int
    y_start: float
    y_end: float
    content_start: int
    content_end: int
    lines: list[dict[str, Any]] = field(default_factory=list)
    flagged: bool = False
    page_height: float = 11.0
    page_width: float = 8.5
    # Number printed on the paper when it differs from the internal number
    # (Hindi papers restart numbering per section; we renumber globally).
    printed_number: int | None = None


@dataclass
class SectionInfo:
    label: str
    marks_per_question: int | None
    question_range: tuple[int, int] | None = None


def _line_content(line: dict[str, Any]) -> str:
    return str(line.get("content") or "")


def _line_polygon(line: dict[str, Any]) -> list[float]:
    return list(line.get("polygon") or [])


def _line_xs(line: dict[str, Any]) -> list[float]:
    poly = _line_polygon(line)
    return poly[0::2]


def _line_ys(line: dict[str, Any]) -> list[float]:
    poly = _line_polygon(line)
    return poly[1::2]


def line_min_x(line: dict[str, Any]) -> float:
    xs = _line_xs(line)
    return min(xs) if xs else 0.0


def line_min_y(line: dict[str, Any]) -> float:
    ys = _line_ys(line)
    return min(ys) if ys else 0.0


def line_max_y(line: dict[str, Any]) -> float:
    ys = _line_ys(line)
    return max(ys) if ys else 0.0


def _span_offset(line: dict[str, Any]) -> int:
    spans = line.get("spans") or []
    if not spans:
        return 0
    return int(spans[0].get("offset") or 0)


def _word_offset(word: dict[str, Any]) -> int:
    span = word.get("span") or {}
    return int(span.get("offset") or 0)


@dataclass
class _PageLine:
    page: int
    page_width: float
    page_height: float
    line: dict[str, Any]
    content_offset: int


@dataclass
class _Anchor:
    number: int
    page: int
    page_width: float
    page_height: float
    x: float
    y: float
    content_offset: int
    # "primary" = "24." / "24)"; "or_loose" = left-column "24 (A)".
    kind: str = "primary"
    # Set when a Hindi section restart renumbered this anchor.
    printed_number: int | None = None


def _iter_page_lines(layout: LayoutDocumentResult) -> list[_PageLine]:
    out: list[_PageLine] = []
    running = 0
    pages = layout.pages or []
    for page in pages:
        for line in page.lines or []:
            local = _span_offset(line)
            out.append(
                _PageLine(
                    page=page.page,
                    page_width=page.width or 8.5,
                    page_height=page.height or 11.0,
                    line=line,
                    content_offset=running + local,
                )
            )
        running += len(page.text or "") + 2
    return out


def _is_hindi(language: str | None) -> bool:
    return (language or "").strip().lower() == "hi"


def _hi_section_label(raw: str) -> str | None:
    cleaned = (raw or "").strip()
    if cleaned in _HI_SECTION_LABEL_MAP:
        return _HI_SECTION_LABEL_MAP[cleaned]
    if len(cleaned) == 1 and cleaned.upper() in "ABCDE":
        return cleaned.upper()
    return None


def _match_section_header(text: str, *, hindi: bool = False) -> str | None:
    raw = _normalize_hi(text) if hindi else (text or "")
    header = SECTION_HEADER_RE.match(raw)
    if header:
        return header.group(1).upper()
    if hindi:
        hi = HI_SECTION_HEADER_RE.match(raw)
        if hi:
            return _hi_section_label(hi.group(1))
    return None


def _match_section_marks(text: str, *, hindi: bool = False) -> int | None:
    raw = _normalize_hi(text) if hindi else (text or "")
    marks_match = SECTION_MARKS_RE.search(raw)
    if marks_match:
        return int(marks_match.group(2))
    if hindi:
        hi = HI_SECTION_MARKS_RE.search(raw)
        if hi:
            return int(hi.group(2))
    return None


def _anchor_number(text: str, *, hindi: bool = False) -> int | None:
    raw = _normalize_hi(text) if hindi else (text or "")
    match = ANCHOR_RE.match(raw)
    if match:
        number = int(match.group(1))
        if number < 1:
            return None
        return number
    if hindi:
        hi = HI_LINE_ANCHOR_RE.match(raw)
        if hi:
            number = int(hi.group(1))
            if number >= 1:
                return number
    return None


def _harvest_word_anchors(
    layout: LayoutDocumentResult,
    *,
    hindi: bool = False,
) -> list[_Anchor]:
    anchors: list[_Anchor] = []
    running = 0
    for page in layout.pages or []:
        page_width = page.width or 8.5
        words = page.words or []
        for index, word in enumerate(words):
            content = str(word.get("content") or "").strip()
            if hindi:
                content = _normalize_hi(content)
            number: int | None = None
            kind = "primary"
            match = WORD_ANCHOR_RE.match(content)
            if match:
                number = int(match.group(1))
            elif content.isdigit() and len(content) <= 2:
                nxt = words[index + 1] if index + 1 < len(words) else None
                nxt_content = str((nxt or {}).get("content") or "").strip()
                if hindi:
                    nxt_content = _normalize_hi(nxt_content)
                if nxt is not None and nxt_content in (".", ")"):
                    number = int(content)
                elif nxt is not None and OR_CHOICE_WORD_RE.match(nxt_content):
                    poly_probe = list(word.get("polygon") or [])
                    xs_probe = poly_probe[0::2]
                    x_probe = min(xs_probe) if xs_probe else page_width
                    # Marks-column "1" + MCQ "(A)" sits on the right; real
                    # OR headers "24 (A)" sit in the question-number column.
                    if x_probe > page_width * SPARSE_PAGE_LEFT_FRACTION:
                        continue
                    number = int(content)
                    kind = "or_loose"
            if number is None or number < 1:
                continue
            poly = list(word.get("polygon") or [])
            xs = poly[0::2]
            ys = poly[1::2]
            if not xs or not ys:
                continue
            anchors.append(
                _Anchor(
                    number=number,
                    page=page.page,
                    page_width=page_width,
                    page_height=page.height or 11.0,
                    x=min(xs),
                    y=min(ys),
                    content_offset=running + _word_offset(word),
                    kind=kind,
                )
            )
        running += len(page.text or "") + 2
    return anchors


def _harvest_line_anchors(
    page_lines: list[_PageLine],
    *,
    hindi: bool = False,
) -> list[_Anchor]:
    anchors: list[_Anchor] = []
    for page_line in page_lines:
        number = _anchor_number(_line_content(page_line.line), hindi=hindi)
        if number is None:
            continue
        anchors.append(
            _Anchor(
                number=number,
                page=page_line.page,
                page_width=page_line.page_width,
                page_height=page_line.page_height,
                x=line_min_x(page_line.line),
                y=line_min_y(page_line.line),
                content_offset=page_line.content_offset,
            )
        )
    return anchors


def _harvest_hindi_line_anchors(page_lines: list[_PageLine]) -> list[_Anchor]:
    """Anchors for "प्रश्न 1."-style headers whose digit sits right of the margin.

    The line's own min-x is the printed "प्रश्न" label at the left margin, so
    these anchors survive the left-band filter that would drop the digit word.
    """
    anchors: list[_Anchor] = []
    for page_line in page_lines:
        text = _normalize_hi(_line_content(page_line.line))
        match = HI_LINE_ANCHOR_RE.match(text)
        if not match:
            continue
        number = int(match.group(1))
        if number < 1:
            continue
        anchors.append(
            _Anchor(
                number=number,
                page=page_line.page,
                page_width=page_line.page_width,
                page_height=page_line.page_height,
                x=line_min_x(page_line.line),
                y=line_min_y(page_line.line),
                content_offset=page_line.content_offset,
            )
        )
    return anchors


def _merge_hindi_anchors(
    word_anchors: list[_Anchor],
    hindi_line_anchors: list[_Anchor],
) -> list[_Anchor]:
    """Combine word anchors with प्रश्न-line anchors, dropping duplicates.

    A "प्रश्न 1." line also yields a "1." word anchor at the digit's x; keep
    the line anchor (left-margin x) and drop the word twin on the same line.
    """
    merged = list(hindi_line_anchors)
    for anchor in word_anchors:
        duplicate = any(
            other.page == anchor.page
            and other.number == anchor.number
            and abs(other.y - anchor.y) < 0.1
            for other in hindi_line_anchors
        )
        if not duplicate:
            merged.append(anchor)
    merged.sort(key=lambda item: (item.page, item.y, item.x))
    return merged


def _greedy_increasing(candidates: list[_Anchor]) -> list[_Anchor]:
    kept: list[_Anchor] = []
    last = 0
    for anchor in candidates:
        if anchor.number > last:
            kept.append(anchor)
            last = anchor.number
    return kept


def _greedy_increasing_with_restarts(
    candidates: list[_Anchor],
    header_positions: list[tuple[int, float]],
) -> list[_Anchor]:
    """Greedy walk that renumbers section restarts instead of dropping them.

    Hindi papers restart at "प्रश्न 1" in each खण्ड; when a low printed number
    follows a section header, continue the global sequence (printed 1 after 20
    becomes internal 21) and remember the printed number on the anchor.
    """
    kept: list[_Anchor] = []
    last = 0
    offset = 0
    prev_pos: tuple[int, float] | None = None
    for anchor in candidates:
        effective = anchor.number + offset
        pos = (anchor.page, anchor.y)
        if effective <= last:
            header_between = prev_pos is not None and any(
                prev_pos < header <= pos for header in header_positions
            )
            restart = (
                anchor.kind == "primary"
                and anchor.number <= HI_RESTART_MAX_START
                and header_between
            )
            if not restart:
                continue
            offset = last
            effective = anchor.number + offset
        if effective != anchor.number:
            anchor.printed_number = anchor.number
            anchor.number = effective
        kept.append(anchor)
        last = effective
        prev_pos = pos
    return kept


def _band_anchors_by_page(candidates: list[_Anchor]) -> list[_Anchor]:
    """Keep anchors in each page's own question-number column.

    Photos and teacher-made PDFs often shift the printed column per page, so a
    global x-median drops continuation questions. Pages with fewer than
    MIN_ANCHORS cannot trust their own median; keep those only if they sit in
    the left portion of the page.

    The median is computed from primary ``N.`` / ``N)`` anchors so a
    marks-column ``1`` + MCQ ``(A)`` cannot slide the band off the left
    number column.
    """
    by_page: dict[int, list[_Anchor]] = {}
    for item in candidates:
        by_page.setdefault(item.page, []).append(item)
    banded: list[_Anchor] = []
    for page in sorted(by_page):
        items = by_page[page]
        primary = [item for item in items if item.kind != "or_loose"]
        if len(items) < MIN_ANCHORS or not primary:
            banded.extend(
                item
                for item in items
                if item.x <= item.page_width * SPARSE_PAGE_LEFT_FRACTION
            )
            continue
        center = median(anchor.x for anchor in primary)
        lo, hi = center - LEFT_BAND_PAD_IN, center + LEFT_BAND_PAD_IN
        banded.extend(item for item in items if lo <= item.x <= hi)
    return banded


def _is_section_header_line(text: str, *, hindi: bool = False) -> bool:
    if _match_section_header(text, hindi=hindi):
        return True
    return _match_section_marks(text, hindi=hindi) is not None


def _harvest_sections(
    page_lines: list[_PageLine],
    *,
    hindi: bool = False,
) -> list[SectionInfo]:
    sections: list[SectionInfo] = []
    for index, page_line in enumerate(page_lines):
        label = _match_section_header(_line_content(page_line.line), hindi=hindi)
        if not label:
            continue
        marks: int | None = None
        same_line = _match_section_marks(_line_content(page_line.line), hindi=hindi)
        if same_line is not None:
            marks = same_line
        elif index + 1 < len(page_lines):
            marks = _match_section_marks(
                _line_content(page_lines[index + 1].line), hindi=hindi
            )
        sections.append(SectionInfo(label=label, marks_per_question=marks))
    return sections


def _section_header_positions(
    page_lines: list[_PageLine],
    *,
    hindi: bool = False,
) -> list[tuple[int, float]]:
    positions: list[tuple[int, float]] = []
    for page_line in page_lines:
        if _match_section_header(_line_content(page_line.line), hindi=hindi):
            positions.append((page_line.page, line_min_y(page_line.line)))
    return positions


def _next_real_anchor(
    filled: list[tuple[int, _Anchor | None, bool]],
    start_index: int,
) -> _Anchor | None:
    for j in range(start_index + 1, len(filled)):
        if filled[j][1] is not None:
            return filled[j][1]
    return None


def _copy_segment_geometry(source: Segment, number: int, *, flagged: bool) -> Segment:
    return Segment(
        number=number,
        page_start=source.page_start,
        page_end=source.page_end,
        y_start=source.y_start,
        y_end=source.y_end,
        content_start=source.content_start,
        content_end=source.content_end,
        flagged=flagged,
        page_height=source.page_height,
        page_width=source.page_width,
        printed_number=source.printed_number,
    )


def segment_document(
    layout: LayoutDocumentResult,
    language: str | None = None,
) -> tuple[list[Segment], list[SectionInfo]]:
    hindi = _is_hindi(language)
    page_lines = _iter_page_lines(layout)
    sections = _harvest_sections(page_lines, hindi=hindi)
    header_ids = {
        id(page_line.line)
        for page_line in page_lines
        if _is_section_header_line(_line_content(page_line.line), hindi=hindi)
    }

    word_anchors = _harvest_word_anchors(layout, hindi=hindi)
    if hindi:
        hindi_lines = _harvest_hindi_line_anchors(page_lines)
        base = word_anchors if len(word_anchors) >= MIN_ANCHORS else _harvest_line_anchors(
            page_lines, hindi=True
        )
        raw_candidates = _merge_hindi_anchors(base, hindi_lines)
    elif len(word_anchors) >= MIN_ANCHORS:
        raw_candidates = word_anchors
    else:
        raw_candidates = _harvest_line_anchors(page_lines)

    if len(raw_candidates) < MIN_ANCHORS:
        return [], []

    banded = _band_anchors_by_page(raw_candidates)
    if len(banded) < MIN_ANCHORS:
        return [], []

    if hindi:
        kept = _greedy_increasing_with_restarts(
            banded, _section_header_positions(page_lines, hindi=True)
        )
    else:
        kept = _greedy_increasing(banded)
    if len(kept) < MIN_ANCHORS:
        return [], []

    # Recover a single-number gap (n → n+2) as a flagged segment.
    filled: list[tuple[int, _Anchor | None, bool]] = []
    for anchor in kept:
        if filled:
            prev_number = filled[-1][0]
            if anchor.number == prev_number + 2:
                filled.append((prev_number + 1, None, True))
        filled.append((anchor.number, anchor, False))

    segments: list[Segment] = []
    for index, (number, anchor, flagged) in enumerate(filled):
        if anchor is None:
            prev = segments[-1] if segments else None
            if prev is None:
                continue
            segments.append(_copy_segment_geometry(prev, number, flagged=True))
            continue

        y_start = anchor.y
        content_start = anchor.content_offset
        next_real = _next_real_anchor(filled, index)
        if next_real is not None:
            page_end = next_real.page
            y_end = next_real.y
            content_end = next_real.content_offset
        else:
            last_page = (layout.pages or [])[-1] if layout.pages else None
            page_end = max(anchor.page, last_page.page if last_page else anchor.page)
            y_end = (
                float(last_page.height or anchor.page_height)
                if last_page and page_end != anchor.page
                else anchor.page_height
            )
            content_end = anchor.content_offset + 10_000
        same_page = page_end == anchor.page
        extent_end = max(y_end, y_start + SLIVER_SPAN_IN) if same_page else y_end
        segments.append(
            Segment(
                number=number,
                page_start=anchor.page,
                page_end=page_end,
                y_start=y_start,
                y_end=extent_end,
                content_start=content_start,
                content_end=max(content_end, content_start + 1),
                flagged=flagged,
                page_height=anchor.page_height,
                page_width=anchor.page_width,
                printed_number=anchor.printed_number,
            )
        )

    # Attach non-header lines to the owning segment by page + y.
    for page_line in page_lines:
        if id(page_line.line) in header_ids:
            continue
        y = line_min_y(page_line.line)
        for segment in segments:
            if page_line.page < segment.page_start or page_line.page > segment.page_end:
                continue
            if page_line.page == segment.page_start and y < segment.y_start - 0.02:
                continue
            if page_line.page == segment.page_end and y >= segment.y_end - 0.02:
                continue
            if segment.page_start == segment.page_end:
                if segment.y_start - 0.02 <= y < segment.y_end - 0.02:
                    segment.lines.append(page_line.line)
                    break
            else:
                if page_line.page == segment.page_start and y >= segment.y_start - 0.02:
                    segment.lines.append(page_line.line)
                    break
                if page_line.page == segment.page_end and y < segment.y_end - 0.02:
                    segment.lines.append(page_line.line)
                    break
                if segment.page_start < page_line.page < segment.page_end:
                    segment.lines.append(page_line.line)
                    break

    for segment in segments:
        if (
            segment.page_start == segment.page_end
            and segment.y_end <= segment.y_start + SLIVER_SPAN_IN
        ):
            segment.flagged = True

    _assign_section_ranges(sections, page_lines, segments, hindi=hindi)
    return segments, sections


def _assign_section_ranges(
    sections: list[SectionInfo],
    page_lines: list[_PageLine],
    segments: list[Segment],
    *,
    hindi: bool = False,
) -> None:
    headers: list[tuple[str, int, float]] = []
    for page_line in page_lines:
        label = _match_section_header(_line_content(page_line.line), hindi=hindi)
        if not label:
            continue
        headers.append((label, page_line.page, line_min_y(page_line.line)))
    for index, section in enumerate(sections):
        start = headers[index] if index < len(headers) else None
        nxt = headers[index + 1] if index + 1 < len(headers) else None
        nums: list[int] = []
        for segment in segments:
            pos = (segment.page_start, segment.y_start)
            if start is not None and pos < (start[1], start[2]):
                continue
            if nxt is not None and pos >= (nxt[1], nxt[2]):
                continue
            nums.append(segment.number)
        if nums:
            section.question_range = (min(nums), max(nums))


def layout_from_pages(
    pages: list[LayoutPageResult],
    *,
    content: str = "",
) -> LayoutDocumentResult:
    return LayoutDocumentResult(pages=pages, content=content, figures=[], tables=[])
