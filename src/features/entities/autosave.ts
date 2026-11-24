import type { QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useCoreMutation } from './api';

const SAVE_DELAY_MS = 600;
const AUTOSAVE = 'autosave';

/**
 * Autosaves, and the campaign mutations, share one serial scope: a save in flight or queued
 * is always finished before the campaign is closed, opened or created.
 */
export const autosaveScope = { scope: { id: AUTOSAVE } };

/** A write that autosaves, and that closing the campaign waits for. */
export const useAutosaveMutation = <V>(run: (value: V) => Promise<unknown>) =>
  useCoreMutation(run, [], { ...autosaveScope, mutationKey: [AUTOSAVE] });

/**
 * Starts watching autosaves. The returned function resolves once none is pending,
 * to false if any of them failed since watching began.
 */
export function watchAutosaves(queryClient: QueryClient) {
  const cache = queryClient.getMutationCache();
  const pending = () => queryClient.isMutating({ mutationKey: [AUTOSAVE] });
  let failed = false;
  const stop = cache.subscribe((event) => {
    if (event.type === 'updated' && event.mutation.options.scope?.id === AUTOSAVE) {
      failed ||= event.mutation.state.status === 'error';
    }
  });
  return () =>
    new Promise<boolean>((resolve) => {
      const check = () => {
        if (pending() > 0) return;
        stop();
        unsubscribe();
        resolve(!failed);
      };
      const unsubscribe = cache.subscribe(check);
      check();
    });
}

const flushers = new Set<() => Promise<unknown> | void>();

/** Registers a debounced write so closing the window can submit it early; returns its undo. */
export function registerFlusher(flush: () => Promise<unknown> | void) {
  flushers.add(flush);
  return () => void flushers.delete(flush);
}

/**
 * Submits every debounced write and waits for all saves to finish.
 * Resolves to false if one failed.
 */
export async function saveAllPending(queryClient: QueryClient) {
  const settled = watchAutosaves(queryClient);
  const flushed = await Promise.all([...flushers].map((flush) => flush()));
  const clean = await settled();
  return clean && flushed.every((ok) => ok !== false);
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Debounced autosave. Each save is submitted as soon as it is due and the mutation scope runs
 * them in order; anything still waiting is submitted on unmount. `flush` resolves to false when
 * the latest save failed: that text stays waiting, and the next edit or flush retries it.
 */
export function useAutosave<T>(save: (value: T) => Promise<unknown>) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const latestSave = useRef(save);
  const pending = useRef<{ value: T } | null>(null);
  const timer = useRef(0);
  const submitted = useRef(0);
  const last = useRef<Promise<boolean>>(Promise.resolve(true));

  useEffect(() => {
    latestSave.current = save;
  }, [save]);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const job = pending.current;
    if (job) {
      pending.current = null;
      const seq = ++submitted.current;
      last.current = latestSave.current(job.value).then(
        () => {
          setStatus(pending.current ? 'saving' : 'saved');
          return true;
        },
        () => {
          // The core already reported it; keep the text for the next try unless newer text exists.
          if (seq === submitted.current) pending.current ??= job;
          setStatus('error');
          return false;
        },
      );
    }
    return last.current;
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

  useEffect(() => registerFlusher(flush), [flush]);

  // A layout effect, so the save is queued in the same commit that removes the screen.
  useLayoutEffect(
    () => () => {
      void flush();
    },
    [flush],
  );

  return { status, schedule, flush };
}
