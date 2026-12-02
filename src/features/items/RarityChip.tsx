import { useLingui } from '@lingui/react/macro';
import { Tooltip } from 'radix-ui';
import { Chip } from '../../components/section/SheetParts';
import { boxToken } from '../npcs/boxColors';
import { useRarities } from './useRarities';

/** The rarity as a chip: its label and color in the game system, or the raw key when the system lacks it. */
export function RarityChip({ rarity }: { rarity: string }) {
  const { t } = useLingui();
  const rarities = useRarities();
  if (!rarities) return null;
  const known = rarities.find((r) => r.key === rarity);
  if (known) return <Chip dot={boxToken(known.color)}>{known.label}</Chip>;
  return (
    <Tooltip.Provider>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <span
            tabIndex={0}
            className="inline-flex items-center rounded-full border border-dashed border-border-subtle px-3 py-0.5 font-num text-xs text-text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
          >
            {rarity}
            <span className="sr-only">{t`, not in this game system`}</span>
          </span>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            sideOffset={4}
            className="z-50 max-w-64 rounded-sm border border-border-subtle bg-surface-modal px-3 py-2 text-sm text-text"
          >
            {t`"${rarity}" is not in this game system. The item keeps it until you pick another rarity.`}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
