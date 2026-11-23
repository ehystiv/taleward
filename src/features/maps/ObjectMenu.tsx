import { useLingui } from '@lingui/react/macro';
import { DropdownMenu } from 'radix-ui';

interface ObjectMenuProps {
  /** Client position of the right-click. */
  at: { x: number; y: number };
  /** Combat entries, for tokens of a combat map. */
  combat?: { inInitiative: boolean; onToggleInitiative: () => void; onConditions: () => void };
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const item = 'cursor-default rounded-sm px-3 py-1.5 outline-none data-[highlighted]:bg-active-bg';

/** The right-click menu of a map object. */
export function ObjectMenu({ at, combat, onEdit, onDelete, onClose }: ObjectMenuProps) {
  const { t } = useLingui();
  return (
    <DropdownMenu.Root open onOpenChange={(open) => !open && onClose()}>
      <DropdownMenu.Trigger asChild>
        <span aria-hidden="true" className="fixed size-0" style={{ left: at.x, top: at.y }} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          aria-label={t`Object menu`}
          align="start"
          className="z-30 flex min-w-32 flex-col rounded-sm border border-gold/40 bg-surface-modal p-1 shadow-2xl"
        >
          <DropdownMenu.Item className={item} onSelect={onEdit}>
            {t`Edit`}
          </DropdownMenu.Item>
          {combat && (
            <>
              <DropdownMenu.Item className={item} onSelect={combat.onToggleInitiative}>
                {combat.inInitiative ? t`Remove from initiative` : t`Add to initiative`}
              </DropdownMenu.Item>
              <DropdownMenu.Item className={item} onSelect={combat.onConditions}>
                {t`Conditions…`}
              </DropdownMenu.Item>
            </>
          )}
          <DropdownMenu.Item className={`${item} text-danger`} onSelect={onDelete}>
            {t`Delete`}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
