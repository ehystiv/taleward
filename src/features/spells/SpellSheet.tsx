import { useLingui } from '@lingui/react/macro';
import { ChevronsUp } from 'lucide-react';
import { DescriptionText } from '../../components/section/DescriptionText';
import { EntityImage } from '../../components/section/EntityImage';
import { SheetTitle, StatBoxes } from '../../components/section/SheetParts';
import type { Entity } from '../entities/types';
import { ConcentrationBadge, KindChip } from './KindChip';
import { spellDataOf } from './spellData';

export function SpellSheet({ spell, color }: { spell: Entity; color: string }) {
  const { t } = useLingui();
  const data = spellDataOf(spell.data);
  const higher = data.higher_levels?.trim();
  return (
    <div className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
      <EntityImage
        assetId={spell.imageAssetId}
        color={color}
        className="aspect-[4/5] w-full border border-gold/60 p-1.5 shadow-[0_0_24px_color-mix(in_srgb,var(--gold)_20%,transparent)]"
      />
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          <KindChip kind={data.spell_kind} />
          {data.concentration && <ConcentrationBadge />}
        </div>
        <StatBoxes
          boxes={[
            { label: t`Range`, value: data.range },
            { label: t`Area`, value: data.area },
            { label: t`Duration`, value: data.duration },
            { label: t`Damage`, value: data.damage },
          ]}
        />
        <SheetTitle>{t`Effect`}</SheetTitle>
        <DescriptionText doc={spell.body} />
        {higher && (
          <section
            aria-label={t`At higher levels`}
            style={{ borderColor: 'var(--sec-spells)' }}
            className="rounded-md border bg-surface-deep p-3"
          >
            <h3
              style={{ color: 'var(--sec-spells)' }}
              className="mb-2 flex items-center gap-2 font-display text-xs uppercase tracking-[0.14em]"
            >
              <ChevronsUp aria-hidden="true" size={14} />
              {t`At higher levels`}
            </h3>
            <p className="whitespace-pre-line">{higher}</p>
          </section>
        )}
      </div>
    </div>
  );
}
