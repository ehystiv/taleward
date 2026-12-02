import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  commands,
  type StatField_Deserialize,
  type StatPreview,
  type StatValue,
} from '../../bindings';

const DEBOUNCE_MS = 300;

function useDebounced(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [value]);
  return settled;
}

const NONE: StatPreview = { values: {}, problems: {} };

type Needed = Pick<StatField_Deserialize, 'key' | 'type' | 'formula' | 'default' | 'min' | 'max'>;

/** The core ignores labels, roles and groups, so only the rest decides when to ask again. */
const needed = ({ key, type, formula, default: value, min, max }: Needed): Needed => ({
  key,
  type,
  formula,
  default: value,
  min,
  max,
});

/**
 * What the core computes for the formula fields, debounced while the inputs change.
 * `pending` is true until the answer matches the latest inputs; `failed` when the core could not answer; `answered` once it has.
 * Without a formula nothing is asked.
 */
export function useStatPreview(
  fields: Needed[],
  values: Record<string, StatValue>,
): StatPreview & { pending: boolean; failed: boolean; answered: boolean } {
  const input = JSON.stringify([fields.map(needed), values]);
  const settled = useDebounced(input);
  const enabled = fields.some((f) => f.formula);
  const { data, isFetching, isError } = useQuery({
    queryKey: ['stat-preview', settled],
    queryFn: () => {
      const [f, v] = JSON.parse(settled) as [Needed[], Record<string, StatValue>];
      return commands.previewStats(
        f.map((field) => ({ ...field, label: field.key })),
        v,
      );
    },
    enabled,
    placeholderData: keepPreviousData,
  });
  const failed = enabled && isError;
  const answer = enabled && data && !failed ? data : NONE;
  return {
    ...answer,
    pending: enabled && !failed && (settled !== input || isFetching),
    failed,
    answered: answer !== NONE,
  };
}
