import { EditorContent, useEditor } from '@tiptap/react';
import { useMemo } from 'react';
import type { Doc_Deserialize } from '../bindings';
import type { Doc } from '../features/entities/types';
import { docOf } from './docJson';
import { editorExtensions } from './extensions';
import { richTextStyles } from './richTextStyles';
import { Toolbar } from './Toolbar';

interface RichTextEditorProps {
  value: Doc | null;
  /** Called on every user edit; an empty document is null. */
  onChange: (doc: Doc_Deserialize | null) => void;
  /** Id of the element labelling the editor. */
  labelledBy: string;
  /** The entity being edited, left out of the @ popup. */
  excludeId?: string;
}

/** Description editor: toolbar, formatting shortcuts and @ mentions. */
export function RichTextEditor({ value, onChange, labelledBy, excludeId }: RichTextEditorProps) {
  const extensions = useMemo(() => editorExtensions({ suggest: true, excludeId }), [excludeId]);
  const editor = useEditor({
    extensions,
    // Only the initial value is loaded; later edits live in the editor.
    content: value,
    immediatelyRender: true,
    onUpdate: ({ editor: e }) => onChange(docOf(e)),
    editorProps: {
      attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': labelledBy },
    },
  });
  return (
    <div className="rounded-sm border border-border-subtle bg-surface-inset focus-within:border-gold focus-within:ring-1 focus-within:ring-gold">
      <Toolbar editor={editor} />
      <EditorContent
        editor={editor}
        className={`${richTextStyles} px-3 py-2 [&_.ProseMirror]:min-h-36 [&_.ProseMirror]:outline-none`}
      />
    </div>
  );
}
