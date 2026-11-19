import { Trans } from '@lingui/react/macro';
import { Trash2 } from 'lucide-react';

export function Footer() {
  return (
    <footer className="flex items-center justify-between border-t border-border-faint px-4 py-2 text-sm text-text-muted">
      <button type="button" className="inline-flex items-center gap-2 hover:text-text">
        <Trash2 aria-hidden="true" size={16} />
        <Trans>Trash</Trans>
      </button>
    </footer>
  );
}
