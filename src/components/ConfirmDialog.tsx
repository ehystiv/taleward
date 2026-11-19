import { useLingui } from '@lingui/react/macro';
import { TriangleAlert } from 'lucide-react';
import { AlertDialog } from 'radix-ui';
import { ghostButton, solidDangerButton } from './styles';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  /** Defaults to "Cancel". */
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Themed confirmation for destructive actions; Esc and Cancel both cancel. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useLingui();
  return (
    <AlertDialog.Root open onOpenChange={(open) => !open && onCancel()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-overlay" />
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-4">
          <AlertDialog.Content className="pointer-events-auto flex w-full max-w-md flex-col gap-4 rounded-md border border-danger/50 bg-surface-modal p-5 shadow-2xl">
            <div className="flex gap-3">
              <TriangleAlert aria-hidden="true" size={22} className="mt-1 shrink-0 text-danger" />
              <div className="flex flex-col gap-1">
                <AlertDialog.Title className="font-display text-lg text-gold">
                  {title}
                </AlertDialog.Title>
                <AlertDialog.Description className="text-text-secondary">
                  {description}
                </AlertDialog.Description>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <AlertDialog.Cancel className={ghostButton}>
                {cancelLabel ?? t`Cancel`}
              </AlertDialog.Cancel>
              <AlertDialog.Action className={solidDangerButton} onClick={onConfirm}>
                {confirmLabel}
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </div>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
