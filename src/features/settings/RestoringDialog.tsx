import { Trans } from '@lingui/react/macro';
import { useBlocker } from '@tanstack/react-router';
import { Dialog } from 'radix-ui';
import { useRestoreStore } from './restoreStore';

/**
 * Rendered once at the root of the GM window, so leaving the page cannot remove it: blocks
 * the window and every route change while a restore runs.
 */
export function RestoreGate() {
  const restoring = useRestoreStore((s) => s.restoring);
  useBlocker({ shouldBlockFn: () => useRestoreStore.getState().restoring, disabled: !restoring });
  return restoring && <RestoringDialog />;
}

function RestoringDialog() {
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay" />
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-4">
          <Dialog.Content
            role="alertdialog"
            aria-busy="true"
            onEscapeKeyDown={(e) => e.preventDefault()}
            onPointerDownOutside={(e) => e.preventDefault()}
            onInteractOutside={(e) => e.preventDefault()}
            className="pointer-events-auto flex w-full max-w-sm flex-col gap-2 rounded-md border border-gold/40 bg-surface-modal p-5 shadow-2xl"
          >
            <Dialog.Title className="font-display text-lg text-gold">
              <Trans>Restoring the backup…</Trans>
            </Dialog.Title>
            <Dialog.Description className="text-text-secondary">
              <Trans>Please wait. The campaign is being replaced.</Trans>
            </Dialog.Description>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
