import { Trans } from '@lingui/react/macro';
import { Download, Plus, Save } from 'lucide-react';
import { ghostButton, goldButton, hint } from '../../components/styles';

interface EditorActionsProps {
  fieldCount: number;
  conditionCount: number;
  problemCount: number;
  /** The core is still checking the formulas. */
  checking: boolean;
  saveDisabled: boolean;
  onAddField: () => void;
  onSave: () => void;
  onExport: () => void;
}

/** Add field, the counts line, save and export of the system editor. */
export function EditorActions({
  fieldCount,
  conditionCount,
  problemCount,
  checking,
  saveDisabled,
  onAddField,
  onSave,
  onExport,
}: EditorActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={ghostButton} onClick={onAddField}>
        <Plus aria-hidden="true" size={15} />
        <Trans>Add field</Trans>
      </button>
      <span className={hint} aria-live="polite">
        <Trans>{fieldCount} fields</Trans>
        {' · '}
        <Trans>{conditionCount} conditions</Trans>
        {problemCount > 0 && (
          <>
            {' · '}
            <Trans>{problemCount} to fix before saving</Trans>
          </>
        )}
        {checking && (
          <>
            {' · '}
            <Trans>Checking formulas…</Trans>
          </>
        )}
      </span>
      <button
        type="button"
        className={`${goldButton} ml-auto`}
        disabled={saveDisabled}
        onClick={onSave}
      >
        <Save aria-hidden="true" size={15} />
        <Trans>Save</Trans>
      </button>
      <button type="button" className={ghostButton} onClick={onExport}>
        <Download aria-hidden="true" size={15} />
        <Trans>Export</Trans>
      </button>
    </div>
  );
}
