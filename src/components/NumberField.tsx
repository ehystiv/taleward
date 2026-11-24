import { useState } from 'react';

interface NumberFieldProps {
  id: string;
  value: number;
  onChange: (value: number) => void;
  /** Extra rule a typed number must pass before it is reported (e.g. greater than 0). */
  accept?: (value: number) => boolean;
  min?: number;
  max?: number;
  step?: number;
  /** Names fields that have no visible label, e.g. inside a table row. */
  'aria-label'?: string;
  className: string;
}

/** A number input that may be empty while typing; only valid numbers are reported. */
export function NumberField({ value, onChange, accept, ...input }: NumberFieldProps) {
  const [text, setText] = useState(String(value));
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setText(String(value));
  }
  return (
    <input
      {...input}
      type="number"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = e.target.valueAsNumber;
        if (!Number.isNaN(n) && (accept?.(n) ?? true)) onChange(n);
      }}
      // Leaving the field empty or invalid shows the current value again.
      onBlur={() => setText(String(value))}
    />
  );
}
