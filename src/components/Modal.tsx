import { useLingui } from '@lingui/react/macro';
import { X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useState, type KeyboardEventHandler, type ReactNode } from 'react';
import { iconButton } from './styles';

const widths = { sm: 'max-w-lg', md: 'max-w-3xl', xl: 'max-w-6xl' };

interface ModalProps {
  title: ReactNode;
  /** Shown under the title. */
  subtitle?: ReactNode;
  /** Rendered between the title and the close button. */
  headerExtra?: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof widths;
  /** Called for Esc, the close button and clicks outside. */
  onClose: () => void;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  /** Content rendered inside the dialog but outside the panel, e.g. edge arrows. */
  edge?: ReactNode;
  children: ReactNode;
}

/** Themed Radix dialog shell: mount it to open it, unmount to close it. */
export function Modal({
  title,
  subtitle,
  headerExtra,
  footer,
  size = 'md',
  onClose,
  onKeyDown,
  edge,
  children,
}: ModalProps) {
  const { t } = useLingui();
  // Radix only restores focus to a Dialog.Trigger, and these dialogs have none.
  const [opener] = useState(() => document.activeElement);
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay" />
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center p-4">
          <Dialog.Content
            aria-describedby={undefined}
            onKeyDown={onKeyDown}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (opener instanceof HTMLElement) opener.focus();
            }}
            className={`pointer-events-auto flex max-h-[calc(100vh-2rem)] w-full flex-col rounded-md border border-gold/40 bg-surface-modal shadow-2xl ${widths[size]}`}
          >
            <header className="flex items-start gap-3 border-b border-border-faint px-5 py-4">
              <div className="min-w-0 flex-1">
                <Dialog.Title className="font-display text-xl break-words text-gold">
                  {title}
                </Dialog.Title>
                {subtitle && <div className="text-sm text-text-secondary">{subtitle}</div>}
              </div>
              {headerExtra}
              <Dialog.Close className={iconButton} aria-label={t`Close`}>
                <X aria-hidden="true" size={18} />
              </Dialog.Close>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer && (
              <footer className="flex flex-wrap items-center gap-2 border-t border-border-faint px-5 py-3">
                {footer}
              </footer>
            )}
            {edge}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
