import { useEffect, type RefObject } from 'react';
import { isPlainKey } from '../../features/help/shortcutGuard';

/** N starts a new entry and / jumps to the section search. */
export function useSectionShortcuts(onNew: () => void, search: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isPlainKey(event)) return;
      if (event.key.toLowerCase() === 'n') onNew();
      else if (event.key === '/') search.current?.focus();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onNew, search]);
}
