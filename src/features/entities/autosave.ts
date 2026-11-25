import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { campaignQuery } from '../campaign/api';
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
 * Starts watching autosaves, or with `all` every write. The returned function resolves once
 * none is pending, to false if any of them failed since watching began.
 */
export function watchAutosaves(queryClient: QueryClient, all = false) {
  const cache = queryClient.getMutationCache();
  const pending = () => queryClient.isMutating(all ? {} : { mutationKey: [AUTOSAVE] });
  let failed = false;
  const stop = cache.subscribe((event) => {
    if (event.type === 'updated' && (all || event.mutation.options.scope?.id === AUTOSAVE)) {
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

/** Submits something still waiting; false means it cannot be saved as it stands. */
type Flusher = () => Promise<unknown> | unknown;
const flushers = new Set<Flusher>();

/** Registers a write that closing the window can submit early; returns its undo. */
export function registerFlusher(flush: Flusher) {
  flushers.add(flush);
  return () => void flushers.delete(flush);
}

/** Registers `flush` for as long as the component is mounted, always calling its latest version. */
export function useFlusher(flush: Flusher) {
  const latest = useRef(flush);
  useEffect(() => {
    latest.current = flush;
  });
  useEffect(() => registerFlusher(() => latest.current()), []);
}

/** A throwing or rejecting flusher counts as a failure, never as a reason to stay open. */
const run = (flush: Flusher) =>
  Promise.resolve()
    .then(flush)
    .then(
      (ok) => ok !== false,
      () => false,
    );

/**
 * Commits the focused field, submits every pending write and waits for all writes to finish.
 * Resolves to false if one failed or something cannot be saved.
 */
export async function saveAllPending(queryClient: QueryClient) {
  const settled = watchAutosaves(queryClient, true);
  // Fields that save on blur get their say first.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  const flushed = await Promise.all([...flushers].map(run));
  const clean = await settled();
  return clean && flushed.every(Boolean);
}

interface Retained {
  value: unknown;
  save: (value: never) => Promise<unknown>;
  campaign: string | undefined;
  unregister: () => void;
}
const retained = new Map<string, Retained>();

function dropRetained(key: string) {
  retained.get(key)?.unregister();
  retained.delete(key);
}

/** Gives up every retained failed save, e.g. when a restore replaces what they belong to. */
export const dropRetainedSaves = () => [...retained.keys()].forEach(dropRetained);

/**
 * A save that failed as its screen went away stays here, one per `key`, so closing the window
 * still knows about it. New text for the key, a success, or another open campaign drops it.
 */
function retainFailed<T>(
  queryClient: QueryClient,
  key: string,
  save: (value: T) => Promise<unknown>,
  value: T,
) {
  // The folder too: an imported copy keeps the id of the campaign it was exported from.
  const campaign = () => {
    const open = queryClient.getQueryData(campaignQuery.queryKey);
    return open ? `${open.id}@${open.folder}` : undefined;
  };
  dropRetained(key);
  const entry: Retained = {
    value,
    save,
    campaign: campaign(),
    unregister: registerFlusher(() => {
      if (campaign() !== entry.campaign) return dropRetained(key);
      return save(value).then(() => {
        if (retained.get(key) === entry) dropRetained(key);
      });
    }),
  };
  retained.set(key, entry);
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Debounced autosave of what `key` names (the same on every mount). Each save is submitted as
 * soon as it is due and the mutation scope runs them in order; anything still waiting is
 * submitted on unmount. `flush` resolves to false when the latest save failed: that text stays
 * waiting, and the next edit or flush retries it.
 */
export function useAutosave<T>(key: string, save: (value: T) => Promise<unknown>) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const latestSave = useRef(save);
  const pending = useRef<{ value: T } | null>(null);
  const timer = useRef(0);
  const submitted = useRef(0);
  const last = useRef<Promise<boolean>>(Promise.resolve(true));
  const queryClient = useQueryClient();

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
      // Newer text supersedes a save that failed on an earlier mount.
      dropRetained(key);
      pending.current = { value };
      setStatus('saving');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush, key],
  );

  useEffect(() => registerFlusher(flush), [flush]);

  // A layout effect, so the save is queued in the same commit that removes the screen.
  useLayoutEffect(
    () => () => {
      void flush().then((saved) => {
        if (!saved && pending.current)
          retainFailed(queryClient, key, latestSave.current, pending.current.value);
      });
    },
    [flush, queryClient, key],
  );

  return { status, schedule, flush };
}
