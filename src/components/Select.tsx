import { Check, ChevronDown } from 'lucide-react';
import { Select as RadixSelect } from 'radix-ui';
import { textInput } from './styles';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  id?: string;
  disabled?: boolean;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  className?: string;
}

// Radix forbids an empty item value, so "no choice" travels as this token.
const EMPTY = '__empty__';
const toRadix = (value: string) => (value === '' ? EMPTY : value);
const fromRadix = (value: string) => (value === EMPTY ? '' : value);

/** Themed replacement for the native select, whose popup follows the OS look. */
export function Select({ value, options, onChange, className, disabled, ...aria }: SelectProps) {
  return (
    <RadixSelect.Root
      value={toRadix(value)}
      onValueChange={(v) => onChange(fromRadix(v))}
      disabled={disabled}
    >
      <RadixSelect.Trigger
        {...aria}
        className={`${textInput} flex cursor-pointer items-center justify-between gap-2 text-left ${className ?? ''}`}
      >
        <span className="min-w-0 flex-1 truncate">
          <RadixSelect.Value />
        </span>
        <RadixSelect.Icon className="shrink-0">
          <ChevronDown aria-hidden="true" size={16} className="text-text-muted" />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          position="popper"
          sideOffset={4}
          className="z-[60] max-h-72 max-w-[min(32rem,90vw)] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border border-border-subtle bg-surface-modal shadow-2xl"
        >
          <RadixSelect.Viewport className="p-1">
            {options.map((option) => (
              <RadixSelect.Item
                key={option.value}
                value={toRadix(option.value)}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-sm px-3 py-1.5 text-text outline-none data-[highlighted]:bg-active-bg data-[highlighted]:text-gold-light"
              >
                <RadixSelect.ItemText>
                  <span className="break-words">{option.label}</span>
                </RadixSelect.ItemText>
                <RadixSelect.ItemIndicator>
                  <Check aria-hidden="true" size={14} className="text-gold" />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
