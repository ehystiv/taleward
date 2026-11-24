import { useLingui } from '@lingui/react/macro';
import { ExternalLink } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { ghostButton } from '../components/styles';
import type { EntitySummary } from '../features/entities/types';
import { useOpenEntity } from '../features/entities/useOpenEntity';
import { itemDataOf, bonusText } from '../features/items/itemData';
import { formatValue } from '../features/items/itemValue';
import { useCurrency } from '../features/items/useCurrency';
import { RarityChip } from '../features/items/RarityChip';
import { spellDataOf } from '../features/spells/spellData';
import { MentionThumb } from './MentionThumb';
import { useTypeLabels } from './typeLabels';

/** Label and value pairs shown under the title; only the ones that have a value. */
function useFacts(entity: EntitySummary): [string, string | null][] {
  const { t } = useLingui();
  const currency = useCurrency();
  if (entity.type === 'item') {
    const item = itemDataOf(entity.data);
    return [
      [t`Value`, item.value === null ? null : formatValue(item.value, currency)],
      [t`Attack`, item.attack],
      [t`Bonus`, item.attack_bonus === null ? null : bonusText(item.attack_bonus)],
      [t`Range`, item.range],
    ];
  }
  if (entity.type === 'spell') {
    const spell = spellDataOf(entity.data);
    return [
      [t`Damage`, spell.damage],
      [t`Range`, spell.range],
    ];
  }
  return [];
}

/** Popover with the key facts of a linked entity and a button to open its sheet. */
export function QuickView({
  entity,
  style,
  children,
}: {
  entity: EntitySummary;
  style: CSSProperties;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const openEntity = useOpenEntity();
  const typeLabel = useTypeLabels()[entity.type];
  const facts = useFacts(entity).filter(([, value]) => value);
  const rarity = entity.type === 'item' ? itemDataOf(entity.data).rarity : null;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={entity.name}
          style={style}
          sideOffset={6}
          collisionPadding={12}
          className="z-50 flex w-72 flex-col gap-3 rounded-md border border-[var(--lc)] bg-surface-modal p-4 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <MentionThumb assetId={entity.imageAssetId} className="size-12" />
            <div className="min-w-0">
              <div className="font-display text-xs text-[var(--lc)]">{typeLabel}</div>
              <h3 className="font-display text-lg leading-tight text-text">{entity.name}</h3>
              {rarity && <RarityChip rarity={rarity} />}
            </div>
          </div>
          {facts.length > 0 && (
            <dl className="grid grid-cols-3 gap-2 text-center">
              {facts.map(([label, value]) => (
                <div key={label} className="rounded-sm bg-surface-inset px-1 py-1.5">
                  <dt className="font-display text-xs text-text-muted">{label}</dt>
                  <dd className="font-num text-text">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {entity.excerpt && <p className="line-clamp-3 text-text-secondary">{entity.excerpt}</p>}
          <button
            type="button"
            className={`${ghostButton} self-end`}
            onClick={() => {
              setOpen(false);
              openEntity(entity);
            }}
          >
            <ExternalLink aria-hidden="true" size={14} />
            {t`Open`}
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
