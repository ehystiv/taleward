import { useLingui } from '@lingui/react/macro';
import type { FieldType } from '../../bindings';
import { typeChanges } from './draftSystem';
import type { DraftField } from './validation';

const FIELD_TYPES: FieldType[] = ['number', 'modifier', 'text', 'dice', 'bool'];

interface FieldTypeSelectProps {
  value: FieldType;
  className: string;
  onChange: (changes: Partial<DraftField>) => void;
}

/** The type of a field; changing it also drops what the new type cannot hold. */
export function FieldTypeSelect({ value, className, onChange }: FieldTypeSelectProps) {
  const { t } = useLingui();
  return (
    <select
      aria-label={t`Type`}
      className={className}
      value={value}
      onChange={(e) => onChange(typeChanges(e.target.value as FieldType))}
    >
      {FIELD_TYPES.map((type) => (
        <option key={type} value={type}>
          {type}
        </option>
      ))}
    </select>
  );
}
