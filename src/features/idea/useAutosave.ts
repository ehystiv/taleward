import { useCallback, useEffect, useRef, useState } from 'react';

const SAVE_DELAY_MS = 600;

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Debounced autosave. Saves run one at a time, in order, and anything still waiting is saved
 * on unmount. `flush` resolves to false when the text could not be saved; it stays waiting and
 * the next edit or flush retries it.
 */
export function useAutosave<T>(save: (value: T) => Promise<unknown>) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const latestSave = useRef(save);
  const pending = useRef<{ value: T } | null>(null);
  const timer = useRef(0);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));

  useEffect(() => {
    latestSave.current = save;
  }, [save]);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const job = pending.current;
    if (job) {
      pending.current = null;
      queue.current = queue.current.then(async () => {
        try {
          await latestSave.current(job.value);
          setStatus(pending.current ? 'saving' : 'saved');
          return true;
        } catch {
          // The core already reported it; keep the text for the next try unless newer text arrived.
          pending.current ??= job;
          setStatus('error');
          return false;
        }
      });
    }
    return queue.current;
  }, []);

  const schedule = useCallback(
    (value: T) => {
      pending.current = { value };
      setStatus('saving');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );

  useEffect(
    () => () => {
      void flush();
    },
    [flush],
  );

  return { status, schedule, flush };
}
