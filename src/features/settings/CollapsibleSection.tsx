import { ChevronRight, CircleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';

interface CollapsibleSectionProps {
  /** Prefix of the heading id. */
  id: string;
  title: ReactNode;
  /** Opens the section, and keeps it open, so errors are never hidden. */
  hasProblems: boolean;
  children: ReactNode;
}

/** A secondary part of the editor: closed until it has something to fix. */
export function CollapsibleSection({ id, title, hasProblems, children }: CollapsibleSectionProps) {
  const [opened, setOpened] = useState(false);

  return (
    <details
      open={opened || hasProblems}
      aria-labelledby={`${id}-title`}
      onToggle={(e) => setOpened(e.currentTarget.open)}
      className="group rounded-sm border border-border-faint p-3"
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          size={16}
          className="text-text-muted group-open:rotate-90"
        />
        <h2 id={`${id}-title`} className="text-lg">
          {title}
        </h2>
        {hasProblems && <CircleAlert aria-hidden="true" size={15} className="text-danger" />}
      </summary>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </details>
  );
}
