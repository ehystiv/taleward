import { useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { BookOpen, ChevronRight } from 'lucide-react';
import { RichText } from '../../editor/RichText';
import type { Entity } from '../entities/types';
import { useOpenEntity } from '../entities/useOpenEntity';
import { DateBadge } from '../journal/DateBadge';
import { journalDateOf } from '../journal/journalDate';
import { ghostButton } from '../../components/styles';

/** The newest journal entry, clamped, with a way to read it in full. */
export function LatestJournal({ entry }: { entry: Entity | null }) {
  const { t } = useLingui();
  const open = useOpenEntity();
  const date = entry && journalDateOf(entry.data);
  return (
    <section aria-labelledby="dashboard-journal" className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-3 border-b border-border-faint pb-2">
        <h2
          id="dashboard-journal"
          className="font-display text-sm text-gold [font-variant:small-caps]"
        >
          {t`Latest journal entry`}
        </h2>
        <Link
          to="/campaign/journal"
          className="inline-flex items-center gap-1 font-display text-xs text-text-muted [font-variant:small-caps] hover:text-gold-light"
        >
          {t`All journal entries`}
          <ChevronRight aria-hidden="true" size={14} />
        </Link>
      </div>
      {entry ? (
        <article className="flex flex-col gap-3 rounded-md border border-border-faint bg-surface p-4">
          <header className="flex flex-col gap-1">
            <h3 className="font-display text-lg text-gold-light">{entry.name}</h3>
            {date && <DateBadge date={date} />}
          </header>
          <div className="max-h-40 overflow-hidden">
            <RichText doc={entry.body} />
          </div>
          <button type="button" className={`${ghostButton} self-start`} onClick={() => open(entry)}>
            <BookOpen aria-hidden="true" size={16} />
            {t`Read full entry`}
          </button>
        </article>
      ) : (
        <p className="italic text-text-secondary">{t`No journal entries yet.`}</p>
      )}
    </section>
  );
}
