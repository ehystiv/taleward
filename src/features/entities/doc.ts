import type { Doc } from '../../bindings';

function nodeText(node: Doc): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  const children = (node.content ?? []) as Doc[];
  // Blocks are separated by a newline; inline nodes (text, breaks) are glued.
  const inline = children.every((c) => c.type === 'text' || c.type === 'hardBreak');
  return children.map(nodeText).join(inline ? '' : '\n');
}

/** Plain text of a document, one line per block. */
export function docToText(doc: Doc | null | undefined): string {
  return doc ? nodeText(doc) : '';
}
