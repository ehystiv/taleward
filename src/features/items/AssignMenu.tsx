import { useLingui } from '@lingui/react/macro';
import { ChevronDown, Package, PackageMinus, UserMinus, UserPlus } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useState } from 'react';
import { ghostButton } from '../../components/styles';
import type { EntitySummary } from '../entities/types';
import { useItemHolders, useSetInPartyChest, useUnassignItem } from './api';
import { isInChest } from './chest';
import { NpcPicker } from './NpcPicker';

const entry =
  'flex cursor-default items-center gap-2 rounded-sm px-3 py-1.5 text-sm outline-none data-[highlighted]:bg-active-bg';

// Same look as the Edit / Move / Duplicate actions of a card, or a button in the sheet.
const triggers = {
  action:
    'inline-flex items-center gap-1 font-display text-xs tracking-[0.06em] text-text-muted [font-variant:small-caps] hover:text-text focus-visible:text-text',
  button: ghostButton,
};

/** Put the item in the party chest or give it to NPCs; the holders load when the menu opens. */
export function AssignMenu({
  item,
  variant = 'action',
}: {
  item: Pick<EntitySummary, 'id' | 'name' | 'data'>;
  variant?: keyof typeof triggers;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const holders = useItemHolders(item.id, open).data ?? [];
  const setInChest = useSetInPartyChest();
  const unassign = useUnassignItem();
  const inChest = isInChest(item);
  return (
    <>
      <DropdownMenu.Root open={open} onOpenChange={setOpen}>
        <DropdownMenu.Trigger aria-label={t`Assign ${item.name}`} className={triggers[variant]}>
          <Package aria-hidden="true" size={13} />
          {t`Assign`}
          <ChevronDown aria-hidden="true" size={12} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            aria-label={t`Assign ${item.name}`}
            className="z-50 flex min-w-64 flex-col rounded-md border border-border-subtle bg-surface-modal p-1 shadow-2xl"
          >
            <DropdownMenu.Item
              className={entry}
              onSelect={() => setInChest.mutate({ id: item.id, inChest: !inChest })}
            >
              {inChest ? (
                <PackageMinus aria-hidden="true" size={15} />
              ) : (
                <Package aria-hidden="true" size={15} />
              )}
              {inChest ? t`Take out of the party chest` : t`Put in the party chest`}
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="my-1 h-px bg-border-faint" />
            <DropdownMenu.Item className={entry} onSelect={() => setPicking(true)}>
              <UserPlus aria-hidden="true" size={15} />
              {t`Assign to an NPC…`}
            </DropdownMenu.Item>
            {holders.map((npc) => (
              <DropdownMenu.Item
                key={npc.id}
                className={entry}
                onSelect={() => unassign.mutate({ itemId: item.id, npcId: npc.id })}
              >
                <UserMinus aria-hidden="true" size={15} />
                {t`Remove from ${npc.name}`}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {picking && <NpcPicker item={item} holders={holders} onClose={() => setPicking(false)} />}
    </>
  );
}
