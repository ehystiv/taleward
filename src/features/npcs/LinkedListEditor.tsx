import { useLingui } from '@lingui/react/macro';
import { Link2, X, type LucideIcon } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useState } from 'react';
import { EntityLinkChip } from '../../components/section/EntityLinkChip';
import { ghostButton, iconButton, textInput } from '../../components/styles';
import type { EntitySummary } from '../entities/types';

interface LinkedListEditorProps {
  title: string;
  Icon: LucideIcon;
  color: string;
  linked: EntitySummary[];
  /** Entities that can still be linked. */
  candidates: EntitySummary[];
  /** Button text, e.g. "Link a weapon". */
  linkLabel: string;
  freeTextLabel: string;
  placeholder: string;
  notes: string;
  onNotes: (text: string) => void;
  onLink: (id: string) => void;
  onUnlink: (id: string) => void;
}

function LinkPicker({
  label,
  candidates,
  onPick,
}: {
  label: string;
  candidates: EntitySummary[];
  onPick: (id: string) => void;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const shown = candidates.filter((e) => e.name.toLowerCase().includes(needle));
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setSearch('');
      }}
    >
      <Popover.Trigger className={ghostButton}>
        <Link2 aria-hidden="true" size={14} />
        {label}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          className="z-50 flex w-64 flex-col gap-2 rounded-md border border-gold/40 bg-surface-modal p-2 shadow-xl"
        >
          <input
            className={textInput}
            type="search"
            aria-label={t`Search by name`}
            placeholder={t`Search by name`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {shown.length === 0 ? (
            <p className="px-1 text-sm italic text-text-muted">{t`Nothing to link.`}</p>
          ) : (
            <ul className="flex max-h-48 flex-col overflow-y-auto">
              {shown.map((entity) => (
                <li key={entity.id}>
                  <button
                    type="button"
                    className="w-full rounded-sm px-2 py-1 text-left hover:bg-active-bg hover:text-gold-light"
                    onClick={() => {
                      onPick(entity.id);
                      setOpen(false);
                    }}
                  >
                    {entity.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function LinkedListEditor(props: LinkedListEditorProps) {
  const { t } = useLingui();
  const { title, Icon, color, linked } = props;
  return (
    <section
      aria-label={title}
      style={{ borderColor: color }}
      className="flex flex-col gap-2 rounded-md border bg-surface-deep p-3"
    >
      <h3
        style={{ color }}
        className="flex items-center gap-2 font-display text-xs uppercase tracking-[0.14em]"
      >
        <Icon aria-hidden="true" size={14} />
        {title}
      </h3>
      {linked.length === 0 ? (
        <p className="italic text-text-muted">{t`Nothing linked yet.`}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-faint">
          {linked.map((entity) => (
            <li key={entity.id} className="flex items-center gap-2 py-1">
              <EntityLinkChip entity={entity} static />
              <button
                type="button"
                className={`${iconButton} ml-auto`}
                aria-label={t`Unlink ${entity.name}`}
                onClick={() => props.onUnlink(entity.id)}
              >
                <X aria-hidden="true" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-start gap-2">
        <LinkPicker label={props.linkLabel} candidates={props.candidates} onPick={props.onLink} />
        <span className="self-center text-sm text-text-muted">{t`or type it as text`}</span>
        <textarea
          rows={2}
          className={`${textInput} min-w-40 flex-1`}
          aria-label={props.freeTextLabel}
          placeholder={props.placeholder}
          value={props.notes}
          onChange={(e) => props.onNotes(e.target.value)}
        />
      </div>
    </section>
  );
}
