import { Trans, useLingui } from '@lingui/react/macro';
import { Download, Plus, Save } from 'lucide-react';
import { ghostButton, goldButton, hint } from '../../components/styles';

interface EditorActionsProps {
  problemCount: number;
  /** The core is still checking the formulas. */
  checking: boolean;
  saveDisabled: boolean;
  onAddField: () => void;
  onSave: () => void;
  onExport: () => void;
}

/** Add field, the problem count, save and export of the system editor. */
export function EditorActions({
  problemCount,
  checking,
  saveDisabled,
  onAddField,
  onSave,
  onExport,
}: EditorActionsProps) {
  const { t } = useLingui();
  return (
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-border-subtle bg-surface py-3">
      <button type="button" className={ghostButton} onClick={onAddField}>
        <Plus aria-hidden="true" size={15} />
        <Trans>Add field</Trans>
      </button>
      <span className={hint} aria-live="polite">
        {problemCount > 0 && (
          <span className="text-danger">
            <Trans>{problemCount} to fix</Trans>
          </span>
        )}
        {problemCount > 0 && checking && ' · '}
        {checking && <Trans>Checking formulas…</Trans>}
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
      <button
        type="button"
        className={ghostButton}
        aria-label={t`Export saved version`}
        title={t`Export saved version`}
        onClick={onExport}
      >
        <Download aria-hidden="true" size={15} />
        <Trans>Export</Trans>
      </button>
    </div>
  );
}
