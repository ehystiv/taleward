import { create } from 'zustand';

/**
 * True from the first save before a restore to the cache reset after it. A store and not a
 * mutation: the restore waits for every running mutation, so it could not wait for itself.
 */
export const useRestoreStore = create<{ restoring: boolean }>(() => ({ restoring: false }));

export const setRestoring = (restoring: boolean) => useRestoreStore.setState({ restoring });
