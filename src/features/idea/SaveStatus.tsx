import { useLingui } from '@lingui/react/macro';
import type { SaveStatus as Status } from '../entities/autosave';

/** Quiet live status of an autosaving area. */
export function SaveStatus({ status }: { status: Status }) {
  const { t } = useLingui();
  const text = {
    idle: '',
    saving: t`Saving…`,
    saved: t`Saved`,
    error: t`Not saved`,
  }[status];
  return (
    <p role="status" className="min-h-5 text-sm text-text-muted">
      {text}
    </p>
  );
}
