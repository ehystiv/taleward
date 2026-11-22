// Tailwind's reset strips list, heading and quote styling, so the document gets it back here.
export const richTextStyles = [
  'leading-relaxed [&_.ProseMirror]:flex [&_.ProseMirror]:flex-col [&_.ProseMirror]:gap-3',
  '[&_h3]:font-display [&_h3]:text-lg [&_h3]:text-gold-light',
  '[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6',
  '[&_blockquote]:border-l-2 [&_blockquote]:border-gold/50 [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-text-secondary',
  '[&_strong]:font-semibold [&_em]:italic',
].join(' ');
