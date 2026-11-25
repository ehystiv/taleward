import { useRef, useState } from 'react';

/**
 * Local edits of an object: `patch` merges fields, `dirty` tells whether anything changed, and
 * `claim` is true once per distinct draft, so saving on window close and again on popover close
 * does not write the same data twice.
 */
export function useDraft<T extends object>(initial: T) {
  const [start] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const sent = useRef<string | null>(null);
  const patch = (changes: Partial<T>) => setDraft((d) => ({ ...d, ...changes }));
  const json = JSON.stringify(draft);
  const claim = () => sent.current !== (sent.current = json);
  return { draft, patch, dirty: json !== JSON.stringify(start), claim };
}
