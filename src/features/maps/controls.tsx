import { Switch } from 'radix-ui';
import { useId, type ReactNode } from 'react';
import { label as labelStyle } from '../../components/styles';

/** A labelled form row. */
export function Field({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={labelStyle}>
        {title}
      </label>
      {children}
    </div>
  );
}

const segment = (active: boolean) =>
  `inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-sm ${
    active
      ? 'border-gold bg-active-bg text-gold-light'
      : 'border-border-subtle text-text-secondary hover:border-gold/60'
  }`;

interface SegmentedProps<T extends string | number> {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
}

/** A row of exclusive toggle buttons. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex gap-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          className={segment(value === o.value)}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A labelled on/off switch. */
export function ToggleSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <Switch.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        className="h-5 w-9 shrink-0 rounded-full border border-border-subtle bg-surface-inset data-[state=checked]:border-gold data-[state=checked]:bg-gold-solid"
      >
        <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-text transition-transform data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-surface-deep" />
      </Switch.Root>
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
    </div>
  );
}
