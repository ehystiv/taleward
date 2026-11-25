import { useEffect } from 'react';
import { blockingOpen } from '../help/shortcutGuard';
import { useSearchStore } from './search-store';

export const isMac = () => /mac/i.test(navigator.platform);

/** Toggles the search palette with Ctrl+K (Cmd+K on macOS), even from inside inputs. */
export function useSearchShortcut() {
  const toggle = useSearchStore((s) => s.toggle);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((isMac() ? e.metaKey : e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!blockingOpen()) toggle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggle]);
}
