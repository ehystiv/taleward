import { useLingui } from '@lingui/react/macro';
import { Select } from '../../components/Select';
import type { FieldType } from '../../bindings';
import { typeChanges } from './draftSystem';
import type { DraftField } from './validation';

const FIELD_TYPES: FieldType[] = ['number', 'modifier', 'text', 'dice', 'bool'];

interface FieldTypeSelectProps {
  value: FieldType;
  onChange: (changes: Partial<DraftField>) => void;
}

/** The type of a field; changing it also drops what the new type cannot hold. */
export function FieldTypeSelect({ value, onChange }: FieldTypeSelectProps) {
  const { t } = useLingui();
  return (
    <Select
      aria-label={t`Type`}
      value={value}
      onChange={(v) => onChange(typeChanges(v as FieldType))}
      options={FIELD_TYPES.map((type) => ({ value: type, label: type }))}
    />
  );
}
