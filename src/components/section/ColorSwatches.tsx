import { useLingui } from '@lingui/react/macro';
import type { BoxColor } from '../../bindings';
import { boxColors } from '../../features/npcs/boxColors';
import { label } from '../styles';

interface ColorSwatchesProps {
  /** Radio group name; unique per picker on the page. */
  name: string;
  value: BoxColor;
  onChange: (color: BoxColor) => void;
  /** Group name for screen readers; defaults to "Color". */
  legend?: string;
}

/** The 8 box-color swatches as a radio group. */
export function ColorSwatches({ name, value, onChange, legend }: ColorSwatchesProps) {
  const { t, i18n } = useLingui();
  return (
    <fieldset className="m-0 flex flex-wrap items-center gap-2 border-0 p-0">
      <legend className={`${label} mb-1 p-0`}>{legend ?? t`Color`}</legend>
      {boxColors.map(({ color, name: colorName, token }) => (
        <label key={color} className="cursor-pointer">
          <input
            type="radio"
            name={name}
            className="peer sr-only"
            aria-label={i18n._(colorName)}
            checked={value === color}
            onChange={() => onChange(color)}
          />
          <span
            style={{ background: token }}
            className="block size-6 rounded-full border-2 border-transparent peer-checked:border-text peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-gold"
          />
        </label>
      ))}
    </fieldset>
  );
}
