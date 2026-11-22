import type { CSSProperties } from 'react';
import { EntityImage } from '../../components/section/EntityImage';
import { SheetTitle } from '../../components/section/SheetParts';
import { RichText } from '../../editor/RichText';
import { useLingui } from '@lingui/react/macro';
import { boxToken } from '../npcs/boxColors';
import type { Entity } from '../entities/types';
import { factionDataOf } from './factionData';
import { MembersPanel } from './MembersPanel';
import { RelationsPanel } from './RelationsPanel';

export function FactionSheet({ faction, color }: { faction: Entity; color: string }) {
  const { t } = useLingui();
  const data = factionDataOf(faction.data);
  const style = { '--c': boxToken(data.color) } as CSSProperties;
  return (
    <div className="flex flex-col gap-6">
      <header
        style={style}
        className="flex items-center gap-4 rounded-md border border-[color-mix(in_srgb,var(--c)_60%,transparent)] bg-[color-mix(in_srgb,var(--c)_16%,var(--surface-modal))] p-4"
      >
        <EntityImage
          assetId={faction.imageAssetId}
          color={color}
          className="size-20 shrink-0 border-2 border-[var(--c)]"
        />
        <div className="min-w-0">
          <h3 className="font-display text-2xl text-[var(--c)]">{faction.name}</h3>
          {data.motto && <p className="italic text-text-secondary">“{data.motto}”</p>}
        </div>
      </header>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <MembersPanel factionId={faction.id} />
        <RelationsPanel factionId={faction.id} />
      </div>
      <section aria-label={t`Description`} className="flex flex-col gap-3">
        <SheetTitle>{t`Description`}</SheetTitle>
        <RichText doc={faction.body} />
      </section>
    </div>
  );
}
