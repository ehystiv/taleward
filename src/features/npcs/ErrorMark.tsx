import { useLingui } from '@lingui/react/macro';
import { AlertCircle } from 'lucide-react';

/** Marks a field the system editor flags as invalid; the message itself stays in the editor. */
export function ErrorMark() {
  const { t } = useLingui();
  return (
    <>
      <AlertCircle aria-hidden="true" size={12} className="ml-1 inline text-danger" />
      <span className="sr-only">{t`has an error in the editor`}</span>
    </>
  );
}
