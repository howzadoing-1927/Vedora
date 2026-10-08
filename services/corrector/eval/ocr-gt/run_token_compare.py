"""Rerun the saved mini finish line and sol-5 through the repaired comparator.

Writes ``eval/ocr-gt/reports/token-compare-v2/``. No OCR calls.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from eval.ocr_pair_prep import prepare_side  # noqa: E402
from eval.ocr_pair_score import extract_blocks  # noqa: E402
from eval.token_compare import (  # noqa: E402
    COMPARATOR_VERSION,
    REFERENCE_CORRECTION_VERSION,
    Token,
    alignment_outcomes,
    compare_documents,
    compare_question,
    compare_token_lists,
    legacy_tokenize,
    tokenize,
)

GT_ROOT = Path(__file__).resolve().parent
REPORT_DIR = GT_ROOT / "reports" / "token-compare-v2"

MINI_SHEETS = [
    ("amit-sir", "DifferentialSolutionBetter"),
    ("amit-sir", "DifferentialSolutionWorse"),
    ("board-topper", "Class 10 Student Answer"),
    ("os-corrector-test", "Student4_CorrectorTest"),
    ("os-corrector-test", "Student10_CorrectorTest"),
    ("os-corrector-test", "Student26_CorrectorTest"),
]
SOL_SHEETS = [
    ("amit-sir", "DifferentialSolutionWorse"),
    ("os-corrector-test", "Student10_CorrectorTest"),
    ("os-corrector-test", "Student4_CorrectorTest"),
]


def _legacy_tokens(text: str) -> list[Token]:
    """Trial tokenizer, including page banners that sat inside a question."""
    return [
        Token("legacy", (piece,), piece, 0, 0, struck=piece.startswith("struck "))
        for piece in legacy_tokenize(text)
    ]


def _bodies(text: str) -> dict[str, str]:
    grouped: dict[str, list[str]] = {}
    for block in extract_blocks(text):
        if block["kind"] != "TEXT":
            continue
        grouped.setdefault(block["q"], []).append(block["body"])
    return {q: "\n".join(parts) for q, parts in grouped.items()}


def _raw(side: dict | None) -> str:
    if not side:
        return ""
    return side.get("raw") or ""


def _artifact(piece: str) -> str | None:
    token = piece.removeprefix("struck ").strip()
    if token == "frac":
        return "leaked_frac"
    if token in {"file", "preprocessed", "png"}:
        return "banner"
    if token in {"d", "b", "s"}:
        return "dotted_heading"
    if token in {"/", "dy", "dx", "dt"}:
        return "split_derivative"
    return None


def _question_note(legacy: dict, repaired: dict) -> dict:
    legacy_diffs = legacy["differences"]
    new_diffs = repaired["differences"]
    categories: dict[str, int] = {}
    for row in legacy_diffs:
        for side in (_raw(row.get("ref")), _raw(row.get("pred"))):
            kind = _artifact(side)
            if kind:
                categories[kind] = categories.get(kind, 0) + 1
    legacy_clean = not legacy_diffs
    repaired_clean = repaired["status"] == "equivalent"
    unexpected = legacy_clean and not repaired_clean
    changed = len(legacy_diffs) != len(new_diffs) or legacy_clean != repaired_clean or bool(
        repaired["unresolved"]
    )
    reasons = []
    if categories.get("dotted_heading"):
        reasons.append(
            "Dotted headings such as D.B.S were split into the letters d, b, and s. "
            "They are one heading token now, and D.B.S stays different from S.B.S."
        )
    if categories.get("split_derivative"):
        reasons.append(
            "dy/dx was three tokens and \\frac{dy}{dx} was one. Both are now one fraction, "
            "while dy/dx and dy/dt stay different."
        )
    if categories.get("leaked_frac"):
        reasons.append(
            "A \\frac the old tokenizer could not read became the word frac. "
            "That span is now either a fraction or an unresolved parse, not a word."
        )
    if categories.get("banner"):
        reasons.append(
            "A pipeline line File N: …-preprocessed.png was counted as student words. "
            "That line is removed before tokenization."
        )
    if repaired["unresolved"] and categories.get("leaked_frac"):
        reasons.append(
            "Where the fraction still cannot be read, the question is incomplete "
            "instead of being called a mismatch."
        )
    return {
        "changed": changed,
        "unexpected": unexpected,
        "legacy_differences": len(legacy_diffs),
        "repaired_differences": len(new_diffs),
        "repaired_unresolved": len(repaired["unresolved"]),
        "legacy_status": "equivalent" if legacy_clean else "different",
        "repaired_status": repaired["status"],
        "artifact_counts": categories,
        "reasons": reasons,
    }


def _pair_status(ref_tokens: list[Token], baseline: list[Token], candidate: list[Token]) -> dict:
    """fixed / introduced / persistent / changed-but-still-wrong, skipping unresolved slots."""
    base = alignment_outcomes(ref_tokens, baseline)
    cand = alignment_outcomes(ref_tokens, candidate)
    counts = {
        "fixed": 0,
        "introduced": 0,
        "persistent": 0,
        "changed_but_still_wrong": 0,
        "unresolved": 0,
    }
    rows = []
    for index, (base_slot, cand_slot) in enumerate(zip(base["ref"], cand["ref"])):
        if base_slot["state"] == "unresolved" or cand_slot["state"] == "unresolved":
            counts["unresolved"] += 1
            continue
        base_bad = base_slot["state"] != "match"
        cand_bad = cand_slot["state"] != "match"
        if not base_bad and not cand_bad:
            continue
        if base_bad and not cand_bad:
            label = "fixed"
        elif cand_bad and not base_bad:
            label = "introduced"
        else:
            base_key = (base_slot.get("pred") or {}).get("key")
            cand_key = (cand_slot.get("pred") or {}).get("key")
            label = "persistent" if base_key == cand_key else "changed_but_still_wrong"
        counts[label] += 1
        if len(rows) < 40:
            rows.append(
                {
                    "label": label,
                    "ref": ref_tokens[index].raw,
                    "baseline": (base_slot.get("pred") or {}).get("raw"),
                    "candidate": (cand_slot.get("pred") or {}).get("raw"),
                }
            )
    return {"counts": counts, "rows": rows}


def _load_gt(paper: str, sheet: str) -> str:
    return (GT_ROOT / "pairs" / paper / sheet / "ref.canonical.txt").read_text(encoding="utf-8")


def _load_ocr(folder: str, paper: str, sheet: str) -> str:
    path = GT_ROOT / folder / paper / f"{sheet}+OCR.md"
    return prepare_side(path.read_text(encoding="utf-8")).canonical


def _sheet_record(paper: str, sheet: str, pred_text: str, gt_text: str) -> dict:
    official = compare_documents(gt_text, pred_text)
    ref_bodies = _bodies(gt_text)
    pred_bodies = _bodies(pred_text)
    notes = []
    for question in official["questions"]:
        q = question["q"]
        if question.get("coverage") != "paired":
            notes.append(
                {
                    "q": q,
                    "changed": False,
                    "unexpected": False,
                    "coverage": question.get("coverage"),
                    "repaired_status": question["status"],
                    "reasons": [],
                }
            )
            continue
        legacy = compare_token_lists(
            _legacy_tokens(ref_bodies.get(q, "")),
            _legacy_tokens(pred_bodies.get(q, "")),
        )
        repaired = compare_question(ref_bodies.get(q, ""), pred_bodies.get(q, ""))
        note = _question_note(legacy, repaired)
        note["q"] = q
        note["coverage"] = "paired"
        notes.append(note)
    return {"official": official, "notes": notes}


def _public_question(question: dict) -> dict:
    kept = {
        "q": question.get("q"),
        "coverage": question.get("coverage"),
        "status": question.get("status"),
        "differences": question.get("differences") or [],
        "unresolved": question.get("unresolved") or [],
        "equivalent_runs": question.get("equivalent_runs"),
    }
    return kept


def _markdown(payload: dict) -> str:
    lines = [
        "# Token comparison after the comparator repair",
        "",
        f"Comparator `{payload['comparator_version']}`. "
        f"Reference corrections `{payload['reference_correction_version']}`.",
        "",
        "This is a correction to the measurement. A shorter difference list means the old tokenizer was wrong about those spans. It does not mean the OCR read the page better. No new OCR was run.",
        "",
        "Compared: human ground truth in `pairs/`, the fresh mini transcriptions in `raw-ocr-mini-finish/`, and the best Sol run in `raw-ocr-sol-5/`.",
        "",
        "## Reference correction",
        "",
    ]
    corrections = payload["reference_corrections"]
    if not corrections:
        lines.append("No reference correction was applied.")
    for item in corrections:
        lines.append(
            f"- `{item['original']}` → `{item['corrected']}` on {item['sheet']} page {item['page']}."
        )
        lines.append(f"  {item['explanation']}")
    lines.append("")
    lines.append(
        "That page 5 line sits outside `[TEXT q=5]`. It is reported as uncovered student text and is not attached to question 5."
    )
    lines.append("")
    for run in payload["runs"]:
        lines.append(f"## {run['name']}")
        lines.append("")
        for sheet in run["sheets"]:
            lines.append(f"### {sheet['paper']} / {sheet['sheet']}")
            lines.append("")
            uncovered = sheet["uncovered_ref"]
            if uncovered:
                preview = uncovered.replace("\n", " ")[:240]
                lines.append(
                    f"Uncovered reference text ({len(uncovered)} characters), not assigned to a question: {preview}"
                )
                lines.append("")
            for note in sheet["notes"]:
                q = note["q"]
                if note.get("coverage") != "paired":
                    lines.append(
                        f"- Question {q}: {note['coverage']}. Status {note['repaired_status']}."
                    )
                    continue
                if not note["changed"] and not note["unexpected"]:
                    continue
                lines.append(
                    f"- Question {q}: trial tokenizer {note['legacy_differences']} differences "
                    f"({note['legacy_status']}); repaired tokenizer {note['repaired_differences']} differences, "
                    f"{note['repaired_unresolved']} unresolved ({note['repaired_status']})."
                )
                if note["unexpected"]:
                    lines.append(
                        "  This question was clean under the trial tokenizer and is not clean now."
                    )
                for reason in note["reasons"]:
                    lines.append(f"  {reason}")
            lines.append("")
            lines.append("Remaining confirmed differences and unresolved spans:")
            lines.append("")
            for question in sheet["questions"]:
                diffs = question["differences"]
                unresolved = question["unresolved"]
                if not diffs and not unresolved:
                    continue
                lines.append(
                    f"- Question {question['q']} ({question['status']}, {question.get('coverage')}): "
                    f"{len(diffs)} differences, {len(unresolved)} unresolved."
                )
                for row in unresolved:
                    lines.append(
                        f"  - unresolved {row['reason']}: `{_raw(row.get('ref'))}` versus `{_raw(row.get('pred'))}`"
                    )
                shown = diffs[:12]
                for row in shown:
                    lines.append(
                        f"  - {row['role']}: `{_raw(row.get('ref'))}` versus `{_raw(row.get('pred'))}`"
                    )
                if len(diffs) > len(shown):
                    lines.append(f"  - {len(diffs) - len(shown)} further differences are in the JSON report.")
                invented = sum(1 for row in diffs if row["role"] == "invented")
                if invented >= 20 and sheet["uncovered_ref"]:
                    lines.append(
                        "  Many invented tokens are writing the ground truth left outside a question tag. "
                        "The comparator does not attach that writing to this question. "
                        "Those rows are not separate misreadings of ink that the reference tagged here."
                    )
            lines.append("")
    lines.append("## Sol against the mini finish line")
    lines.append("")
    lines.append(
        "Each label is a reference token. Unresolved slots are omitted here and listed in the evaluator-repair section. Fixed means Sol matches the ground truth where mini does not. That is a reading difference on these saved transcriptions, not evidence that Sol improved because the tokenizer changed."
    )
    lines.append("")
    for row in payload["sol_against_mini"]:
        counts = row["counts"]
        lines.append(
            f"- {row['paper']} / {row['sheet']}: fixed {counts['fixed']}, "
            f"introduced {counts['introduced']}, persistent {counts['persistent']}, "
            f"changed but still wrong {counts['changed_but_still_wrong']}, "
            f"unresolved slots {counts['unresolved']}."
        )
    lines.append("")
    lines.append("## Evaluator repair")
    lines.append("")
    lines.append(
        "These rows are tokenizer or reference failures. They are not confirmed recognition errors and they are not inputs to the next OCR prompt or model trial."
    )
    lines.append("")
    if not payload["evaluator_repair"]:
        lines.append("None.")
    for row in payload["evaluator_repair"]:
        lines.append(
            f"- {row['run']} {row['paper']} / {row['sheet']} question {row['q']}: "
            f"{row['reason']}. Reference `{row['ref']}`. OCR `{row['pred']}`."
        )
    lines.append("")
    return "\n".join(lines)


def build() -> dict:
    corrections_seen = []
    runs = []
    repair_rows = []
    stored = {}
    for name, folder, sheets in (
        ("mini-finish", "raw-ocr-mini-finish", MINI_SHEETS),
        ("sol-5", "raw-ocr-sol-5", SOL_SHEETS),
    ):
        run_sheets = []
        for paper, sheet in sheets:
            gt = _load_gt(paper, sheet)
            pred = _load_ocr(folder, paper, sheet)
            record = _sheet_record(paper, sheet, pred, gt)
            official = record["official"]
            if official["reference_corrections_applied"] and not corrections_seen:
                corrections_seen = official["reference_corrections_applied"]
            questions = [_public_question(question) for question in official["questions"]]
            for question in questions:
                for row in question["unresolved"]:
                    repair_rows.append(
                        {
                            "run": name,
                            "paper": paper,
                            "sheet": sheet,
                            "q": question["q"],
                            "reason": row["reason"],
                            "ref": _raw(row.get("ref")),
                            "pred": _raw(row.get("pred")),
                        }
                    )
            run_sheets.append(
                {
                    "paper": paper,
                    "sheet": sheet,
                    "notes": record["notes"],
                    "questions": questions,
                    "uncovered_ref": official["uncovered_student_text"]["ref"],
                    "banners_removed": official["banners_removed"],
                }
            )
            stored[(name, paper, sheet)] = (gt, pred)
        runs.append({"name": name, "sheets": run_sheets})

    sol_against_mini = []
    for paper, sheet in SOL_SHEETS:
        gt, mini = stored[("mini-finish", paper, sheet)]
        _, sol = stored[("sol-5", paper, sheet)]
        mini_q = {item["q"]: item for item in compare_documents(gt, mini)["questions"]}
        sol_q = {item["q"]: item for item in compare_documents(gt, sol)["questions"]}
        bodies = _bodies(gt)
        pred_mini = _bodies(mini)
        pred_sol = _bodies(sol)
        counts = {
            "fixed": 0,
            "introduced": 0,
            "persistent": 0,
            "changed_but_still_wrong": 0,
            "unresolved": 0,
        }
        for q in sorted(set(mini_q) & set(sol_q), key=str):
            if mini_q[q].get("coverage") != "paired" or sol_q[q].get("coverage") != "paired":
                continue
            piece = _pair_status(
                tokenize(bodies.get(q, "")).tokens,
                tokenize(pred_mini.get(q, "")).tokens,
                tokenize(pred_sol.get(q, "")).tokens,
            )
            for key, value in piece["counts"].items():
                counts[key] += value
        sol_against_mini.append({"paper": paper, "sheet": sheet, "counts": counts})

    return {
        "comparator_version": COMPARATOR_VERSION,
        "reference_correction_version": REFERENCE_CORRECTION_VERSION,
        "reference_corrections": corrections_seen,
        "runs": runs,
        "sol_against_mini": sol_against_mini,
        "evaluator_repair": repair_rows,
    }


def main() -> None:
    payload = build()
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    (REPORT_DIR / "report.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (REPORT_DIR / "report.md").write_text(_markdown(payload), encoding="utf-8")
    print(f"wrote {REPORT_DIR}")


if __name__ == "__main__":
    main()
