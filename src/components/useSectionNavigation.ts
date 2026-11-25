import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { sections } from '../app/sections';
import { inTextField, overlayOpen } from '../features/help/shortcutGuard';
import { hasModKey } from '../features/help/shortcuts';

// Matched by physical key, so layouts where digits need Shift (AZERTY) work too.
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => `Digit${n}`);

/** Ctrl+1 to Ctrl+9 and Ctrl+0 open the first ten sections, in sidebar order. */
export function useSectionNavigation() {
  const navigate = useNavigate();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const section = sections[DIGITS.indexOf(event.code)];
      if (!section || !hasModKey(event) || event.repeat) return;
      if (inTextField(event.target) || overlayOpen()) return;
      event.preventDefault();
      void navigate({ to: section.to });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);
}
