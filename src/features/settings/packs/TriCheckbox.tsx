import { useEffect, useRef } from 'react';
import type { CheckState } from './packTree';

interface TriCheckboxProps {
  state: CheckState;
  label: string;
  onToggle: () => void;
  disabled?: boolean;
}

/** A checkbox that can also show "some of what is inside is ticked". */
export function TriCheckbox({ state, label, onToggle, disabled }: TriCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'mixed';
  }, [state]);
  return (
    <input
      ref={ref}
      type="checkbox"
      className="size-4 shrink-0 accent-gold-solid"
      aria-label={label}
      checked={state === 'checked'}
      disabled={disabled}
      onChange={onToggle}
    />
  );
}
