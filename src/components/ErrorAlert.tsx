import { CircleAlert } from 'lucide-react';
import { useErrorMessage } from '../features/campaign/errors';

/** Inline error of a panel; renders nothing when there is no error. */
export function ErrorAlert({ error }: { error: unknown }) {
  const message = useErrorMessage();
  if (!error) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-sm border border-danger/55 bg-danger/10 p-3"
    >
      <CircleAlert aria-hidden="true" size={16} className="mt-1 shrink-0 text-danger" />
      <span>{message(error)}</span>
    </div>
  );
}
