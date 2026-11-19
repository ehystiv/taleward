import type { Doc, Doc_Deserialize } from '../../bindings';

/** Plain text to a minimal ProseMirror document, one paragraph per line (ADR 0010). */
export function textToDoc(text: string): Doc_Deserialize {
  const paragraphs = text
    .split(/\r?\n/)
    .map((line): Doc_Deserialize =>
      line === ''
        ? { type: 'paragraph' }
        : { type: 'paragraph', content: [{ type: 'text', text: line }] },
    );
  return { type: 'doc', content: paragraphs };
}

function nodeText(node: Doc): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  const children = (node.content ?? []) as Doc[];
  // Blocks are separated by a newline; inline nodes (text, breaks) are glued.
  const inline = children.every((c) => c.type === 'text' || c.type === 'hardBreak');
  return children.map(nodeText).join(inline ? '' : '\n');
}

/** Plain text of a document, one line per block; the inverse of `textToDoc`. */
export function docToText(doc: Doc | null | undefined): string {
  return doc ? nodeText(doc) : '';
}
