import { EntityImage } from '../../components/section/EntityImage';
import { RichText } from '../../editor/RichText';
import type { Entity } from '../entities/types';
import { DateBadge } from './DateBadge';
import { journalDateOf } from './journalDate';

export function JournalSheet({ entry, color }: { entry: Entity; color: string }) {
  const date = journalDateOf(entry.data);
  return (
    <div className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
      <EntityImage
        assetId={entry.imageAssetId}
        color={color}
        className="aspect-[4/3] w-full border border-gold/30"
      />
      <div className="flex min-w-0 flex-col gap-4">
        {date && <DateBadge date={date} large />}
        <RichText doc={entry.body} />
      </div>
    </div>
  );
}
