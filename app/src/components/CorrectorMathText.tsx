import { useEffect, useRef, type RefObject } from 'react';
import katex from 'katex';
import renderMathInElement from 'katex/contrib/auto-render';
import 'katex/dist/katex.min.css';
import {
  layoutCorrectorMath,
  type CorrectorLayoutPart,
  type CorrectorMathMode,
} from '../lib/corrector-math-layout';
import { katexTrustsStrikeMarkup, readableMathFallback } from '../lib/strike-spans';
import '../styles/math-text.css';

const RENDER_OPTIONS = {
  delimiters: [
    { left: '$$', right: '$$', display: true },
    { left: '\\[', right: '\\]', display: true },
    { left: '\\(', right: '\\)', display: false },
    { left: '$', right: '$', display: false },
  ],
  throwOnError: false,
  errorColor: '#b91c1c',
  trust: katexTrustsStrikeMarkup,
};

function appendStruckLines(
  parent: HTMLElement,
  text: string,
  className: string,
  prose = false,
) {
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    if (index > 0) parent.append(document.createTextNode('\n'));
    if (!line) return;
    const span = document.createElement('span');
    span.className = className;
    if (prose) span.dataset.mathProse = 'true';
    span.textContent = line;
    parent.append(span);
  });
}

function appendPart(parent: HTMLElement, part: CorrectorLayoutPart) {
  if (part.kind === 'table' && part.rows) {
    const wrap = document.createElement('div');
    wrap.className = 'math-text-table-wrap';
    const table = document.createElement('table');
    table.className = 'math-text-table';
    part.rows.forEach((row, rowIndex) => {
      const tr = document.createElement('tr');
      const cellTag = part.headerRow && rowIndex === 0 ? 'th' : 'td';
      for (const cell of row) {
        const td = document.createElement(cellTag);
        for (const piece of cell) appendPart(td, piece);
        tr.append(td);
      }
      table.append(tr);
    });
    wrap.append(table);
    parent.append(wrap);
    return;
  }

  if (part.kind === 'math') {
    let html: string;
    try {
      html = katex.renderToString(part.text, {
        displayMode: part.display,
        throwOnError: true,
        strict: 'ignore',
        trust: katexTrustsStrikeMarkup,
      });
    } catch {
      appendPart(parent, {
        kind: 'fallback',
        text: readableMathFallback(part.text),
        display: false,
        struck: part.struck,
      });
      return;
    }
    const template = document.createElement('template');
    template.innerHTML = html;
    const node = template.content.firstElementChild;
    if (!node) return;
    if (part.struck) {
      const strike = document.createElement('span');
      strike.className = 'math-strike';
      strike.append(node);
      parent.append(strike);
    } else {
      parent.append(node);
    }
    return;
  }

  if (part.kind === 'fallback') {
    const className = part.struck ? 'math-text__fallback math-strike' : 'math-text__fallback';
    if (part.struck) appendStruckLines(parent, part.text, className);
    else parent.append(Object.assign(document.createElement('span'), { className, textContent: part.text }));
    return;
  }

  if (part.struck) {
    appendStruckLines(parent, part.text, 'math-strike', true);
    return;
  }

  const span = document.createElement('span');
  span.dataset.mathProse = 'true';
  span.textContent = part.text;
  parent.append(span);
}

function useCorrectorMathRender(
  text: string,
  mode: CorrectorMathMode,
  containerRef: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    el.replaceChildren();
    for (const part of layoutCorrectorMath(text, mode)) appendPart(el, part);

    el.querySelectorAll<HTMLElement>('[data-math-prose]').forEach((node) => {
      renderMathInElement(node, RENDER_OPTIONS);
      node.querySelectorAll('.katex-error').forEach((errorNode) => {
        const raw = errorNode.textContent ?? '';
        const fallback = document.createElement('span');
        fallback.className = 'math-text__fallback';
        fallback.textContent = readableMathFallback(raw) || raw;
        errorNode.replaceWith(fallback);
      });
    });
  }, [text, mode, containerRef]);
}

/** KaTeX for corrector grading reports. Each delimited span is drawn on its own. */
export default function CorrectorMathText({
  text,
  mode = 'auto',
  className,
}: {
  text: string;
  mode?: CorrectorMathMode;
  className?: string;
}) {
  const divRef = useRef<HTMLDivElement>(null);
  const spanRef = useRef<HTMLSpanElement>(null);
  const inline = mode === 'inline';

  useCorrectorMathRender(text, mode, inline ? spanRef : divRef);

  if (!text?.trim()) return null;

  const classNames = [className ?? 'math-content', inline ? 'math-inline' : ''].filter(Boolean).join(' ');

  if (inline) {
    return <span ref={spanRef} className={classNames} />;
  }

  return <div ref={divRef} className={classNames} />;
}
