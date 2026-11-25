import { useState } from 'react';

/** Local edits of an object: `patch` merges fields, `dirty` tells whether anything changed. */
export function useDraft<T extends object>(initial: T) {
  const [start] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const patch = (changes: Partial<T>) => setDraft((d) => ({ ...d, ...changes }));
  return { draft, patch, dirty: JSON.stringify(draft) !== JSON.stringify(start) };
}
