import { useLingui } from '@lingui/react/macro';
import { Search } from 'lucide-react';
import { useSearchStore } from './search-store';
import { isMac } from './useSearchShortcut';

/** Header trigger for the search palette; the label and shortcut hint hide on narrow widths. */
export function SearchButton() {
  const { t } = useLingui();
  const setOpen = useSearchStore((s) => s.setOpen);
  return (
    <button
      type="button"
      aria-label={t`Search everything`}
      title={`${t`Search everything`} (${isMac() ? '⌘' : 'Ctrl'} K)`}
      onClick={() => setOpen(true)}
      className="inline-flex items-center gap-2 whitespace-nowrap rounded-sm border border-border-subtle bg-surface-inset px-3 py-1 text-sm text-text-muted hover:border-gold hover:text-text-secondary"
    >
      <Search aria-hidden="true" size={16} />
      <span className="max-[1440px]:hidden">{t`Search`}</span>
      <kbd className="font-num text-xs max-[1440px]:hidden">{isMac() ? '⌘ K' : 'Ctrl K'}</kbd>
    </button>
  );
}
