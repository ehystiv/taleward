import type { Editor, JSONContent } from '@tiptap/react';
import type { Doc_Deserialize } from '../bindings';

/** The editor's content as a core document; an empty editor is null. */
export function docOf(editor: Editor): Doc_Deserialize | null {
  // Our schema only produces node and mark shapes the core accepts (see extensions.ts).
  return editor.isEmpty ? null : (editor.getJSON() as JSONContent as Doc_Deserialize);
}
