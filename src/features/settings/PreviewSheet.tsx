import { useLingui } from '@lingui/react/macro';
import type { GameSystem } from '../../bindings';
import { StatBlocks } from '../npcs/StatBlocks';
import type { Stats } from '../npcs/stats';

export function PreviewSheet({
  system,
  stats,
  flagged,
}: {
  system: GameSystem;
  stats: Stats;
  flagged: ReadonlySet<string>;
}) {
  const { t } = useLingui();
  return (
    <div className="flex flex-col gap-4">
      <h4 className="font-display text-lg">{t`Sample NPC`}</h4>
      <StatBlocks system={system} stats={stats} showEmpty flagged={flagged} />
    </div>
  );
}
