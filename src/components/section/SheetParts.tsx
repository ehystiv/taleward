import type { CSSProperties, ReactNode } from 'react';

const smallLabel =
  'font-display text-xs tracking-[0.08em] text-text-muted [font-variant:small-caps]';

/** Neutral pill used for a sheet's type, rarity and kind; `dot` is an optional color marker. */
export function Chip({ children, dot }: { children: ReactNode; dot?: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-border-subtle px-3 py-0.5 font-display text-xs text-text-secondary">
      {dot && (
        <span
          aria-hidden="true"
          style={{ background: dot } as CSSProperties}
          className="size-2 rounded-full"
        />
      )}
      {children}
    </span>
  );
}

export interface StatBoxValue {
  label: string;
  value: string | null | undefined;
}

/** Boxes of labeled values; a box without a value is left out. */
export function StatBoxes({ boxes }: { boxes: StatBoxValue[] }) {
  const filled = boxes.filter((b) => b.value !== null && b.value !== undefined && b.value !== '');
  if (filled.length === 0) return null;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-3">
      {filled.map(({ label, value }) => (
        <div
          key={label}
          className="rounded-md border border-border-faint bg-surface-inset px-2 py-3 text-center"
        >
          <span className={`${smallLabel} block`}>{label}</span>
          <span className="block font-num text-xl text-text">{value}</span>
        </div>
      ))}
    </div>
  );
}

/** A section title with a rule, like the NPC sheet's column titles. */
export function SheetTitle({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 font-display text-xs uppercase tracking-[0.14em] text-text-muted after:h-px after:flex-1 after:bg-border-faint">
      {children}
    </div>
  );
}
