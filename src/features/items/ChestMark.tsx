import { useLingui } from '@lingui/react/macro';
import { Package } from 'lucide-react';

/** Marks an item that is in the party chest. */
export function ChestMark() {
  const { t } = useLingui();
  return (
    <span className="inline-flex items-center gap-1 text-xs text-gold">
      <Package aria-hidden="true" size={13} />
      {t`Party chest`}
    </span>
  );
}
