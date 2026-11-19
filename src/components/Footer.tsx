import { Trans } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { Trash2 } from 'lucide-react';
import { useTrash } from '../features/entities/api';

export function Footer() {
  const count = useTrash().data?.length ?? 0;
  return (
    <footer className="flex items-center justify-between border-t border-border-faint px-4 py-2 text-sm text-text-muted">
      <Link
        to="/campaign/trash"
        className="inline-flex items-center gap-2 hover:text-text"
        activeProps={{ className: 'text-gold-light' }}
      >
        <Trash2 aria-hidden="true" size={16} />
        <Trans>Trash</Trans> <span className="font-num">({count})</span>
      </Link>
    </footer>
  );
}
