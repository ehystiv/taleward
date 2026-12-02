import { Trans, useLingui } from '@lingui/react/macro';
import { KeyedColorRows } from './KeyedColorRows';
import type { DraftKeyedRow, KeyedRowProblem } from './validation';

interface RaritiesEditorProps {
  rarities: DraftKeyedRow[];
  problems: Map<string, KeyedRowProblem>;
  onChange: (rarities: DraftKeyedRow[]) => void;
}

/** Item rarities of the system: label, key and color per row, in rank order. */
export function RaritiesEditor({ rarities, problems, onChange }: RaritiesEditorProps) {
  const { t } = useLingui();
  return (
    <KeyedColorRows
      id="rarities"
      text={{
        title: <Trans>Rarities</Trans>,
        hint: (
          <Trans>
            The rarity choices of items in this system, lowest first. Items already using a removed
            rarity keep it.
          </Trans>
        ),
        empty: <Trans>No rarities. Items in this system have no rarity choice.</Trans>,
        add: <Trans>Add rarity</Trans>,
        labelField: t`Rarity label`,
        keyField: t`Rarity key`,
        moveUp: (name) => t`Move ${name} up`,
        moveDown: (name) => t`Move ${name} down`,
        remove: (name) => t`Remove rarity ${name}`,
      }}
      rows={rarities}
      problems={problems}
      onChange={onChange}
    />
  );
}
