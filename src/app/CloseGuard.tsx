import { useLingui } from '@lingui/react/macro';
import { useQueryClient } from '@tanstack/react-query';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { saveAllPending } from '../features/entities/autosave';

/** How long closing waits for pending saves before it asks. */
export const SAVE_WAIT_MS = 3000;

/** Saves pending text when the GM window is asked to close; asks before closing over a failure. */
export function CloseGuard() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const [answer, setAnswer] = useState<((close: boolean) => void) | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    const listening = getCurrentWindow().onCloseRequested(async (event) => {
      // A second request while the first is still saving or asking changes nothing.
      if (busy.current) return event.preventDefault();
      busy.current = true;
      let timer = 0;
      const timedOut = new Promise<false>((resolve) => {
        timer = window.setTimeout(() => resolve(false), SAVE_WAIT_MS);
      });
      try {
        const saved = await Promise.race([saveAllPending(queryClient), timedOut]);
        // Returning without preventing the event lets Tauri close the window.
        if (saved) return;
        // A minimized window could not show the question.
        const win = getCurrentWindow();
        await win.unminimize().catch(() => {});
        await win.setFocus().catch(() => {});
        const closeAnyway = await new Promise<boolean>((resolve) => setAnswer(() => resolve));
        if (!closeAnyway) event.preventDefault();
      } finally {
        window.clearTimeout(timer);
        busy.current = false;
      }
    });
    return () => void listening.then((unlisten) => unlisten());
  }, [queryClient]);

  const reply = (close: boolean) => {
    answer?.(close);
    setAnswer(null);
  };
  return (
    answer && (
      <ConfirmDialog
        title={t`Close anyway?`}
        description={t`Some changes are not saved. If you close now they are lost.`}
        confirmLabel={t`Close anyway`}
        cancelLabel={t`Keep open`}
        onConfirm={() => reply(true)}
        onCancel={() => reply(false)}
      />
    )
  );
}
