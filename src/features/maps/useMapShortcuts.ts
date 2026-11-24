import { useEffect } from 'react';
import { isPlainKey } from '../help/shortcutGuard';
import { mapKeys, type MapKeyAction } from '../help/shortcuts';

/** Letter keys that pick a map tool or open Add unit. */
export function useMapShortcuts(onAction: (action: MapKeyAction) => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = mapKeys[event.key.toLowerCase()];
      if (!action || !isPlainKey(event)) return;
      event.preventDefault();
      onAction(action);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onAction]);
}
