import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { MentionChip } from './MentionChip';

/** A mention inside the editor: clickable only when the document is read-only. */
export function MentionNodeView({ node, editor }: NodeViewProps) {
  return (
    <NodeViewWrapper as="span">
      <MentionChip id={String(node.attrs.id)} interactive={!editor.isEditable} />
    </NodeViewWrapper>
  );
}
