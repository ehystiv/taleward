import { useLingui } from '@lingui/react/macro';
import { Gem } from 'lucide-react';
import { DescriptionText } from '../../components/section/DescriptionText';
import { EntityImage } from '../../components/section/EntityImage';
import { Chip, SheetTitle, StatBoxes } from '../../components/section/SheetParts';
import type { Entity } from '../entities/types';
import { itemDataOf } from './itemData';
import { RarityChip } from './RarityChip';
import { bonusText } from './itemData';

export function ItemSheet({ item, color }: { item: Entity; color: string }) {
  const { t } = useLingui();
  const data = itemDataOf(item.data);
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
        </div>
        <StatBoxes
          boxes={[
            { label: t`Value`, value: data.value === null ? null : String(data.value) },
            { label: t`Weight`, value: data.weight === null ? null : String(data.weight) },
            { label: t`Attack`, value: data.attack },
            { label: t`Range`, value: data.range },
            { label: t`Attack bonus`, value: bonusText(data.attack_bonus) },
          ]}
        />
        <SheetTitle>{t`Description`}</SheetTitle>
        <DescriptionText doc={item.body} />
      </div>
    </div>
  );
}
