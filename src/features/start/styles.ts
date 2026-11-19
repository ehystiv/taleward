export const panel =
  'flex min-w-0 flex-col gap-4 rounded-md border border-border-faint bg-surface p-5';
export const panelTitle = 'flex items-center gap-2 text-lg [&>svg]:text-gold';
export const label =
  'font-display text-xs tracking-[0.08em] text-text-muted [font-variant:small-caps]';
export const field =
  'flex min-w-0 items-center gap-2 rounded-sm border border-border-subtle bg-surface-inset px-3 focus-within:border-gold';
export const hint = 'text-sm text-text-muted';
export const button =
  'inline-flex items-center gap-2 rounded-sm px-4 py-2 font-display text-sm tracking-[0.06em] disabled:cursor-not-allowed disabled:opacity-50';
export const goldButton = `${button} bg-gold-solid text-surface-deep enabled:hover:brightness-110`;
export const ghostButton = `${button} border border-border-subtle text-text-secondary enabled:hover:border-gold enabled:hover:text-gold-light`;
