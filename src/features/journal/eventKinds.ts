import { useLingui } from '@lingui/react/macro';
import type { EventKind } from '../../bindings';

export const eventKinds: EventKind[] = ['history', 'deadline', 'session', 'other'];

export function useEventKindLabels(): Record<EventKind, string> {
  const { t } = useLingui();
  return { history: t`History`, deadline: t`Deadline`, session: t`Session`, other: t`Other` };
}

// Literal class names so Tailwind generates them; the colors are the `--ev-*` tokens.
export const eventKindClasses: Record<EventKind, { fill: string; badge: string }> = {
  history: { fill: 'bg-ev-history', badge: 'border-ev-history text-ev-history' },
  deadline: { fill: 'bg-ev-deadline', badge: 'border-ev-deadline text-ev-deadline' },
  session: { fill: 'bg-ev-session', badge: 'border-ev-session text-ev-session' },
  other: { fill: 'bg-ev-other', badge: 'border-ev-other text-ev-other' },
};
