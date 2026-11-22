import { EditorContent, useEditor } from '@tiptap/react';
import { useMemo } from 'react';
import type { Doc } from '../features/entities/types';
import { editorExtensions } from './extensions';
import { richTextStyles } from './richTextStyles';

/** A description as formatted text with mention chips that open a quick view. */
export function RichText({ doc }: { doc: Doc | null }) {
  const extensions = useMemo(() => editorExtensions({ suggest: false }), []);
  const editor = useEditor({ extensions, content: doc, editable: false, immediatelyRender: true }, [
    doc,
  ]);
  if (!doc) return null;
  return <EditorContent editor={editor} className={richTextStyles} />;
}
