#!/usr/bin/env python3
"""Render a verification page: source question-paper images next to the
extracted questions (LaTeX rendered with MathJax).

Usage:
  python3 render_review.py <setup.json> <question_paper.pdf> <out.html> "<Title>"
"""

from __future__ import annotations

import base64
import html
import io
import json
import sys
from pathlib import Path

import pypdfium2 as pdfium


def _pages_as_data_uris(pdf_path: Path, scale: float = 2.0) -> list[str]:
    uris: list[str] = []
    doc = pdfium.PdfDocument(str(pdf_path))
    try:
        for i in range(len(doc)):
            page = doc[i]
            pil = page.render(scale=scale).to_pil().convert("RGB")
            buf = io.BytesIO()
            pil.save(buf, format="JPEG", quality=80)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            uris.append(f"data:image/jpeg;base64,{b64}")
    finally:
        doc.close()
    return uris


def _question_block(q: dict) -> str:
    num = html.escape(str(q.get("questionNumber") or ""))
    label = html.escape(str(q.get("questionLabel") or ""))
    question = html.escape(q.get("question") or "")
    passage = html.escape(q.get("passage") or "")
    parts = [f'<div class="q"><div class="qnum">{label or num}</div>']
    if passage:
        parts.append(f'<div class="passage">{passage}</div>')
    parts.append(f'<div class="qtext">{question}</div>')

    # MCQ options (structured field). Wrap bare LaTeX so MathJax renders it.
    opts = q.get("options")
    if opts:
        lis = []
        for o in opts:
            key = html.escape(str(o.get("key") or ""))
            txt = o.get("text") or ""
            if "\\" in txt and "\\(" not in txt and "\\[" not in txt:
                txt = f"\\({txt}\\)"
            lis.append(f"<li><b>{key})</b> {html.escape(txt)}</li>")
        parts.append('<ul class="opts">' + "".join(lis) + "</ul>")

    # Sub-questions (case-study / multi-part items like (i),(ii),(iii)).
    subq = q.get("subQuestions")
    if subq:
        lis = []
        for s in subq:
            sn = html.escape(str(s.get("questionNumber") or ""))
            body = html.escape(s.get("body") or "").replace("\n", "<br>")
            lis.append(f"<li><b>{sn}</b> {body}</li>")
        parts.append('<ul class="subq"><div class="sublabel">sub-parts</div>' + "".join(lis) + "</ul>")

    # OR branches (internal choice: (a) … OR (b) …).
    orb = q.get("orBranches")
    if orb:
        blocks = []
        for b in orb:
            lbl = html.escape(str(b.get("label") or ""))
            txt = html.escape(b.get("text") or "").replace("\n", "<br>")
            sub = ""
            for sp in (b.get("subParts") or []):
                body = sp.get("body") if isinstance(sp, dict) else str(sp)
                sub += f"<li>{html.escape(body or '').replace(chr(10), '<br>')}</li>"
            block = f'<div class="orb"><b>OR branch ({lbl})</b><div>{txt}</div>'
            if sub:
                block += f"<ul>{sub}</ul>"
            block += "</div>"
            blocks.append(block)
        parts.append('<div class="orwrap"><div class="sublabel">internal choice</div>' + "".join(blocks) + "</div>")

    # Bound diagram images (figures the extractor captured for this question).
    imgs: list[str] = []
    for dg in (q.get("diagrams") or []):
        b64 = dg.get("imageBase64")
        if b64:
            lbl = html.escape(str(dg.get("label") or "figure"))
            imgs.append(f'<div class="dg"><div class="dglabel">figure {lbl}</div><img src="data:image/png;base64,{b64}"/></div>')
    if not imgs:
        for ri in (q.get("referenceImages") or []):
            b64 = ri.get("dataBase64")
            if b64:
                mime = ri.get("mimeType") or "image/png"
                imgs.append(f'<div class="dg"><img src="data:{mime};base64,{b64}"/></div>')
    if imgs:
        parts.append('<div class="dgwrap"><div class="dghead">captured diagram(s)</div>' + "".join(imgs) + "</div>")
    elif q.get("needsDiagram"):
        parts.append('<div class="nodg">⚠ marked as needing a diagram, but none captured</div>')

    parts.append(f'<details><summary>raw source</summary><pre>{question}</pre></details>')
    parts.append("</div>")
    return "\n".join(parts)


def main() -> int:
    setup_path = Path(sys.argv[1])
    pdf_path = Path(sys.argv[2])
    out_path = Path(sys.argv[3])
    title = sys.argv[4] if len(sys.argv) > 4 else pdf_path.stem

    setup = json.loads(setup_path.read_text(encoding="utf-8"))
    questions = setup.get("questions") or []
    page_uris = _pages_as_data_uris(pdf_path)

    imgs = "\n".join(f'<img src="{uri}" loading="lazy"/>' for uri in page_uris)
    qblocks = "\n".join(_question_block(q) for q in questions)

    doc = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>{html.escape(title)} — extraction review</title>
<script>
window.MathJax = {{ tex: {{ inlineMath: [['\\\\(','\\\\)']], displayMath: [['\\\\[','\\\\]']] }},
  options: {{ skipHtmlTags: ['script','noscript','style','textarea','pre'] }} }};
</script>
<script src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js" async></script>
<style>
  body {{ font-family: -apple-system, Segoe UI, Roboto, sans-serif; margin: 0; color: #1a1a1a; }}
  header {{ padding: 12px 16px; background: #2f3b30; color: #fff; position: sticky; top: 0; z-index: 5; }}
  header h1 {{ font-size: 16px; margin: 0; }}
  header .sub {{ font-size: 12px; opacity: .85; }}
  .wrap {{ display: flex; gap: 0; align-items: flex-start; }}
  .col {{ flex: 1 1 50%; height: calc(100vh - 52px); overflow-y: auto; padding: 16px; box-sizing: border-box; }}
  .col.src {{ background: #f4f4ef; border-right: 2px solid #ddd; }}
  .col.src img {{ width: 100%; border: 1px solid #ccc; margin-bottom: 12px; box-shadow: 0 1px 4px rgba(0,0,0,.15); }}
  .colhead {{ font-weight: 700; font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #555; margin-bottom: 10px; position: sticky; top: 0; background: inherit; padding: 4px 0; }}
  .q {{ border: 1px solid #e2e2dc; border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; background: #fff; }}
  .qnum {{ font-weight: 700; color: #2f6f4f; margin-bottom: 4px; }}
  .passage {{ font-style: italic; color: #444; margin-bottom: 6px; }}
  .qtext {{ line-height: 1.5; }}
  ul.opts {{ margin: 8px 0 0; padding-left: 20px; }}
  ul.opts li {{ margin: 2px 0; }}
  .sublabel {{ font-size: 11px; color: #2f6f4f; font-weight: 700; margin: 8px 0 4px; }}
  ul.subq {{ margin: 8px 0 0; padding-left: 20px; }}
  ul.subq li {{ margin: 2px 0; }}
  .orwrap {{ margin-top: 8px; }}
  .orb {{ margin: 6px 0; padding: 6px 8px; background: #f7f7f4; border-radius: 6px; }}
  .sublabel {{ font-size: 11px; color: #2f6f4f; font-weight: 700; margin: 8px 0 4px; }}
  ul.subq {{ margin: 8px 0 0; padding-left: 20px; }}
  ul.subq li {{ margin: 2px 0; }}
  .orwrap {{ margin-top: 8px; }}
  .orb {{ margin: 6px 0; padding: 6px 8px; background: #f7f7f4; border-radius: 6px; }}
  .dgwrap {{ margin-top: 8px; padding: 8px; background:#f0f6f2; border:1px solid #cfe3d6; border-radius:6px; }}
  .dghead, .dglabel {{ font-size:11px; color:#2f6f4f; font-weight:700; margin-bottom:4px; }}
  .dg img {{ max-width: 100%; border:1px solid #ccc; background:#fff; margin-bottom:6px; }}
  .nodg {{ margin-top:8px; font-size:12px; color:#8a5a00; background:#fff7e6; border:1px solid #ffe1a8; border-radius:6px; padding:6px 8px; }}
  details {{ margin-top: 6px; }}
  summary {{ cursor: pointer; font-size: 11px; color: #888; }}
  pre {{ white-space: pre-wrap; background: #f7f7f4; padding: 8px; border-radius: 6px; font-size: 12px; }}
</style></head>
<body>
<header><h1>{html.escape(title)}</h1>
<div class="sub">{len(questions)} extracted question(s) · {len(page_uris)} source page(s) · compare left (source) vs right (extracted)</div></header>
<div class="wrap">
  <div class="col src"><div class="colhead">Source question paper</div>{imgs}</div>
  <div class="col"><div class="colhead">Extracted questions (rendered)</div>{qblocks}</div>
</div>
</body></html>"""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(doc, encoding="utf-8")
    print(f"wrote {out_path} ({out_path.stat().st_size} bytes, {len(questions)} questions, {len(page_uris)} pages)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
