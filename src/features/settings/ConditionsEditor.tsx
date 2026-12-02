import { Trans, useLingui } from '@lingui/react/macro';
import { KeyedColorRows } from './KeyedColorRows';
import type { DraftKeyedRow, KeyedRowProblem } from './validation';

interface ConditionsEditorProps {
  conditions: DraftKeyedRow[];
  problems: Map<string, KeyedRowProblem>;
  onChange: (conditions: DraftKeyedRow[]) => void;
}

/** Status conditions tokens can carry: label, key and color per row, reorderable. */
export function ConditionsEditor({ conditions, problems, onChange }: ConditionsEditorProps) {
  const { t } = useLingui();
  return (
    <KeyedColorRows
      id="conditions"
      text={{
        title: <Trans>Conditions</Trans>,
        hint: (
          <Trans>
            Statuses a token can carry in combat, such as Stunned. Labels only, no rules.
          </Trans>
        ),
        add: <Trans>Add condition</Trans>,
        labelField: t`Condition label`,
        keyField: t`Condition key`,
        moveUp: (name) => t`Move ${name} up`,
        moveDown: (name) => t`Move ${name} down`,
        remove: (name) => t`Remove condition ${name}`,
      }}
      rows={conditions}
      problems={problems}
      onChange={onChange}
    />
  );
}
