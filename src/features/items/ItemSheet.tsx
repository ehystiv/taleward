import { useLingui } from '@lingui/react/macro';
import { Gem } from 'lucide-react';
import { RichText } from '../../editor/RichText';
import { EntityImage } from '../../components/section/EntityImage';
import { Chip, SheetTitle, StatBoxes } from '../../components/section/SheetParts';
import type { Entity } from '../entities/types';
import { useOpenEntity } from '../entities/useOpenEntity';
import { useItemHolders } from './api';
import { AssignMenu } from './AssignMenu';
import { ChestMark } from './ChestMark';
import { bonusText, itemDataOf } from './itemData';
import { formatValue } from './itemValue';
import { RarityChip } from './RarityChip';
import { useCurrency } from './useCurrency';

export function ItemSheet({ item, color }: { item: Entity; color: string }) {
  const { t } = useLingui();
  const data = itemDataOf(item.data);
  const currency = useCurrency();
  const open = useOpenEntity();
  const holders = useItemHolders(item.id, true).data ?? [];
  return (
    <div className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
      <EntityImage
        assetId={item.imageAssetId}
        color={color}
        className="aspect-[4/5] w-full border border-gold/60 p-1.5 shadow-[0_0_24px_color-mix(in_srgb,var(--gold)_20%,transparent)]"
      />
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {data.rarity && <RarityChip rarity={data.rarity} />}
          <Chip>
            <Gem aria-hidden="true" size={13} style={{ color }} />
            {t`Item`}
          </Chip>
          {data.in_party_chest && <ChestMark />}
          <AssignMenu item={item} variant="button" />
        </div>
        <StatBoxes
          boxes={[
            {
              label: t`Value`,
              value: data.value === null ? null : formatValue(data.value, currency),
            },
            { label: t`Weight`, value: data.weight === null ? null : String(data.weight) },
            { label: t`Attack`, value: data.attack },
            { label: t`Range`, value: data.range },
            { label: t`Attack bonus`, value: bonusText(data.attack_bonus) },
          ]}
        />
        {holders.length > 0 && (
          <section aria-label={t`Carried by`} className="flex flex-col gap-2">
            <SheetTitle>{t`Carried by`}</SheetTitle>
            <ul className="flex flex-wrap gap-2">
              {holders.map((npc) => (
                <li key={npc.id}>
                  <button
                    type="button"
                    className="font-display text-text hover:text-gold-light"
                    onClick={() => open(npc)}
                  >
                    {npc.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <SheetTitle>{t`Description`}</SheetTitle>
        <RichText doc={item.body} />
      </div>
    </div>
  );
}
