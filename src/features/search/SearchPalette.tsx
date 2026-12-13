import { Plural, useLingui } from '@lingui/react/macro';
import { Search } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useRef, useState, type KeyboardEvent } from 'react';
import type { SearchHit } from '../../bindings';
import { sectionOfType } from '../../app/sections';
import { EntityImage } from '../../components/section/EntityImage';
import { hint } from '../../components/styles';
import { useSearchEntities } from '../entities/api';
import { linkColorVar } from '../entities/linkColor';
import { splitSnippet } from '../entities/snippet';
import { useOpenEntity } from '../entities/useOpenEntity';
import { groupHits } from './groupHits';
import { useSearchStore } from './search-store';
import { useSearchShortcut } from './useSearchShortcut';

/** Global search palette; always mounted so the shortcut works anywhere in the shell. */
export function SearchPalette() {
  useSearchShortcut();
  const open = useSearchStore((s) => s.open);
  const setOpen = useSearchStore((s) => s.setOpen);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      {open && <PaletteContent />}
    </Dialog.Root>
  );
}

function PaletteContent() {
  const { t } = useLingui();
  const setOpen = useSearchStore((s) => s.setOpen);
  const openEntity = useOpenEntity();
  // Radix only restores focus to a Dialog.Trigger, and the palette has none.
  const trigger = useRef(document.activeElement);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const { data } = useSearchEntities(query);
  const blank = query.trim() === '';
  const groups = blank ? [] : groupHits(data ?? []);
  // Flat list in visual order, so the keyboard follows what is on screen.
  const hits = groups.flatMap((g) => g.hits);
  const current = Math.min(active, hits.length - 1);

  const choose = (hit: SearchHit) => {
    setOpen(false);
    openEntity(hit);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive(Math.max(0, Math.min(hits.length - 1, current + step)));
    } else if (e.key === 'Enter' && hits[current]) {
      e.preventDefault();
      choose(hits[current]);
    }
  };

  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay" />
      <div className="pointer-events-none fixed inset-0 z-40 flex justify-center p-4 pt-[12vh]">
        <Dialog.Content
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (trigger.current instanceof HTMLElement) trigger.current.focus();
          }}
          className="pointer-events-auto flex max-h-[70vh] w-full max-w-[620px] flex-col self-start overflow-hidden rounded-md border border-gold bg-surface-modal shadow-2xl"
        >
          <Dialog.Title className="sr-only">{t`Search everything`}</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-border-faint px-4 py-3">
            <Search aria-hidden="true" size={20} className="text-gold" />
            <input
              autoFocus
              role="combobox"
              aria-expanded={!blank}
              aria-controls="search-results"
              aria-activedescendant={hits[current] ? `search-hit-${hits[current].id}` : undefined}
              aria-label={t`Search everything`}
              placeholder={t`Search names and descriptions across the campaign`}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              className="min-w-0 flex-1 bg-transparent text-lg text-text outline-none"
            />
            {!blank && (
              <span className="font-num text-xs whitespace-nowrap text-text-muted">
                <Plural value={hits.length} one="# result" other="# results" />
              </span>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pb-2">
            {blank && (
              <p className={`${hint} px-4 py-3`}>
                {t`Search names and descriptions across the campaign`}
              </p>
            )}
            {!blank && data && hits.length === 0 && (
              <p className={`${hint} px-4 py-3`}>{t`No matches for "${query}"`}</p>
            )}
            <div id="search-results" role="listbox" aria-label={t`Results`}>
              {groups.map((group) => {
                const section = sectionOfType(group.type);
                const title = section ? t(section.label) : group.type;
                return (
                  <div key={group.type} role="group" aria-label={title} className="px-2 pt-2">
                    <h4
                      aria-hidden="true"
                      className="px-2 pb-1 text-[0.625rem] tracking-[0.14em] text-text-muted uppercase"
                    >
                      {title}
                    </h4>
                    {group.hits.map((hit) => (
                      <Row
                        key={hit.id}
                        hit={hit}
                        selected={hit === hits[current]}
                        onChoose={choose}
                      />
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </Dialog.Content>
      </div>
    </Dialog.Portal>
  );
}

interface RowProps {
  hit: SearchHit;
  selected: boolean;
  onChoose: (hit: SearchHit) => void;
}

function Row({ hit, selected, onChoose }: RowProps) {
  return (
    <div
      id={`search-hit-${hit.id}`}
      role="option"
      aria-selected={selected}
      onClick={() => onChoose(hit)}
      ref={(el) => {
        if (selected) el?.scrollIntoView?.({ block: 'nearest' });
      }}
      className={`grid cursor-pointer grid-cols-[32px_minmax(0,1fr)] gap-x-3 rounded-sm p-2 ${selected ? 'bg-active-bg shadow-[inset_2px_0_0_var(--gold)]' : 'hover:bg-active-bg/60'}`}
    >
      <EntityImage
        assetId={hit.imageAssetId ?? null}
        color={linkColorVar(hit.type)}
        className="row-span-2 size-8 border border-border-subtle"
      />
      <span className="truncate text-text" title={hit.name}>
        {hit.name}
      </span>
      {hit.snippet && (
        <span className="line-clamp-2 text-sm text-text-secondary">
          {splitSnippet(hit.snippet).map((run, i) =>
            run.match ? (
              <mark key={i} className="bg-transparent font-semibold text-gold-light">
                {run.text}
              </mark>
            ) : (
              run.text
            ),
          )}
        </span>
      )}
    </div>
  );
}
