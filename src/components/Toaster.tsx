import { useLingui } from '@lingui/react/macro';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { Toast } from 'radix-ui';
import { iconButton } from './styles';
import { useToastStore } from './toast-store';

const DURATION = { info: 4000, error: 7000 };

export function Toaster() {
  const { t } = useLingui();
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  return (
    <Toast.Provider swipeDirection="left" label={t`Message`}>
      {toasts.map(({ id, text, tone }) => {
        const Icon = tone === 'error' ? CircleAlert : CircleCheck;
        return (
          <Toast.Root
            key={id}
            duration={DURATION[tone]}
            onOpenChange={(open) => !open && dismiss(id)}
            className="flex items-center gap-3 rounded-md border border-border-subtle bg-surface-modal px-4 py-3 shadow-lg"
          >
            <Icon
              aria-hidden="true"
              size={18}
              className={tone === 'error' ? 'text-danger' : 'text-gold'}
            />
            <Toast.Description className="flex-1">{text}</Toast.Description>
            <Toast.Close className={iconButton} aria-label={t`Dismiss message`}>
              <X aria-hidden="true" size={16} />
            </Toast.Close>
          </Toast.Root>
        );
      })}
      <Toast.Viewport className="fixed right-4 bottom-4 z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 outline-none" />
    </Toast.Provider>
  );
}
