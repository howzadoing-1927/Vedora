export type PyqSolveNode = {
  questionKey: string;
  contentMd: string;
  choiceMode: string;
  nodeKind: string;
  options: Array<{ label: string; contentMd: string }>;
  children: PyqSolveNode[];
};

export type PyqSolveItem = {
  questionNumber: string;
  questionLabel: string;
  question: string;
  confidence: number;
  hasInternalChoice?: boolean;
  orBranches?: Array<{ label: string; text: string }>;
};

const ROMAN = /^(i{1,3}|iv|v|vi{0,3}|ix|x)$/i;

/** Line label the homework solver already recognises, such as `(i)` or `(a)`. */
function solverPartLabel(questionKey: string): string {
  const tail = questionKey.split('/').filter(Boolean).pop() ?? questionKey;
  if (ROMAN.test(tail) || /^[a-d]$/i.test(tail)) return `(${tail.toLowerCase()})`;
  return tail;
}

function optionBlock(node: PyqSolveNode): string {
  if (!node.options.length) return '';
  return node.options.map((option) => `(${option.label}) ${option.contentMd}`.trim()).join('\n');
}

function alternativeNodes(node: PyqSolveNode): PyqSolveNode[] {
  return node.choiceMode === 'one'
    ? node.children.filter((child) => child.nodeKind === 'alternative')
    : [];
}

function partText(node: PyqSolveNode): string {
  const alternatives = alternativeNodes(node);
  const blocks = [node.contentMd.trim()];
  if (alternatives.length) {
    blocks.push(
      alternatives
        .map((child) => `${solverPartLabel(child.questionKey)} ${child.contentMd.trim()}`.trim())
        .join('\n\n'),
    );
  } else {
    for (const child of node.children) {
      const text = partText(child);
      if (text) blocks.push(`${solverPartLabel(child.questionKey)} ${text}`.trim());
    }
  }
  const options = optionBlock(node);
  if (options) blocks.push(options);
  return blocks.filter(Boolean).join('\n\n');
}

/**
 * One homework-shaped solve item per paper question.
 * OR alternatives stay inside one item. Case-study parts stay inside the parent.
 */
export function buildPyqSolveItem(node: PyqSolveNode): PyqSolveItem {
  const alternatives = alternativeNodes(node);
  if (alternatives.length >= 2) {
    return {
      questionNumber: node.questionKey,
      questionLabel: `Q${node.questionKey}`,
      question: node.contentMd.trim(),
      confidence: 1,
      hasInternalChoice: true,
      orBranches: alternatives.slice(0, 2).map((child) => ({
        label: solverPartLabel(child.questionKey).replace(/[()]/g, ''),
        text: partText(child),
      })),
    };
  }
  return {
    questionNumber: node.questionKey,
    questionLabel: `Q${node.questionKey}`,
    question: partText(node),
    confidence: 1,
  };
}
