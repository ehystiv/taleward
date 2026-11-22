import Mention from '@tiptap/extension-mention';
import { ReactNodeViewRenderer, type Extensions } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { MentionNodeView } from './MentionNodeView';
import { mentionSuggestion } from './mentionSuggestion';

// A mention stores only the target id; the name is looked up so renames never break it.
const MentionNode = Mention.extend({
  addAttributes: () => ({ id: { default: null } }),
  addNodeView: () => ReactNodeViewRenderer(MentionNodeView),
});

/**
 * Only the nodes and marks the core accepts. `excludeId` is left out of the @ popup;
 * without `suggest` (read-only) there is no popup at all.
 */
export function editorExtensions(options: { suggest: boolean; excludeId?: string }): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [3] },
      code: false,
      codeBlock: false,
      horizontalRule: false,
      strike: false,
      underline: false,
      link: false,
      listKeymap: false,
      dropcursor: false,
      gapcursor: false,
      trailingNode: false,
    }),
    options.suggest
      ? MentionNode.configure({ suggestion: mentionSuggestion(options.excludeId) })
      : MentionNode,
  ];
}
