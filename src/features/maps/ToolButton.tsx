import type { ComponentPropsWithRef, ReactNode } from 'react';

interface ToolButtonProps extends Omit<ComponentPropsWithRef<'button'>, 'children'> {
  label: string;
  icon: ReactNode;
  /** Toggled on, for the active tool. */
  pressed?: boolean;
  /** Shown but inert: for tools that arrive in a later milestone. */
  unavailable?: string;
}

/** An icon button of the map toolbar. */
export function ToolButton({
  label,
  icon,
  pressed,
  unavailable,
  onClick,
  ...rest
}: ToolButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={unavailable ? `${label}: ${unavailable}` : label}
      aria-pressed={unavailable ? undefined : pressed}
      aria-disabled={unavailable ? true : undefined}
      onClick={unavailable ? undefined : onClick}
      className={`inline-grid size-9 place-items-center rounded-sm ${
        unavailable
          ? 'cursor-not-allowed text-text-muted opacity-50'
          : pressed
            ? 'bg-active-bg text-gold-light'
            : 'text-text-secondary hover:bg-active-bg hover:text-gold-light'
      }`}
      {...rest}
    >
      {icon}
    </button>
  );
}
