import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { render, waitFor } from '@testing-library/react';

function Harness({ onReady }: { onReady: (text: () => string) => void }) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: '<p>Hello</p>',
    immediatelyRender: true,
  });
  if (editor) onReady(() => editor.getText());
  return <EditorContent editor={editor} />;
}

describe('TipTap in jsdom', () => {
  it('mounts with StarterKit and accepts content', async () => {
    let text = () => '';
    render(<Harness onReady={(t) => (text = t)} />);

    await waitFor(() => expect(text()).toBe('Hello'));
  });
});
