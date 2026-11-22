import { PluginKey } from '@tiptap/pm/state';
import { ReactRenderer } from '@tiptap/react';
import { exitSuggestion, type SuggestionOptions, type SuggestionProps } from '@tiptap/suggestion';
import { MentionPopup, type MentionPopupHandle, type MentionPopupProps } from './MentionPopup';

const MentionPluginKey = new PluginKey('mention');

/** The @ trigger: renders the popup; positioning is done by the suggestion plugin. */
export const mentionSuggestion = (excludeId?: string): Omit<SuggestionOptions, 'editor'> => ({
  char: '@',
  pluginKey: MentionPluginKey,
  // Inside a modal the popup must live in the dialog, or Radix treats clicks on it as outside.
  container: '[role="dialog"]',
  render: () => {
    let renderer: ReactRenderer<MentionPopupHandle, MentionPopupProps> | null = null;
    let unmount: (() => void) | undefined;
    const propsOf = (p: SuggestionProps): MentionPopupProps => ({
      query: p.query,
      excludeId,
      onPick: (id) => p.command({ id }),
      onClose: () => exitSuggestion(p.editor.view, MentionPluginKey),
    });
    return {
      onStart: (p) => {
        renderer = new ReactRenderer(MentionPopup, { props: propsOf(p), editor: p.editor });
        unmount = p.mount(renderer.element);
      },
      onUpdate: (p) => renderer?.updateProps(propsOf(p)),
      onKeyDown: ({ event }) => renderer?.ref?.onKeyDown(event) ?? false,
      onExit: () => {
        unmount?.();
        renderer?.destroy();
        renderer = null;
      },
    };
  },
});
