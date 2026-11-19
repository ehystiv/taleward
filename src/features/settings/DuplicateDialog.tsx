import { Trans, useLingui } from '@lingui/react/macro';
import { useState, type SubmitEvent } from 'react';
import { ErrorAlert } from '../../components/ErrorAlert';
import { Modal } from '../../components/Modal';
import { toast } from '../../components/toast-store';
import { ghostButton, goldButton, label, textInput } from '../../components/styles';
import type { SystemSummary } from '../../bindings';
import { useDuplicateSystem } from './api';
import { isValidSystemId } from './validation';

interface DuplicateDialogProps {
  source: SystemSummary;
  onClose: () => void;
}

/** Asks for the id and name of the copy; the copy lands in the library, ready to edit. */
export function DuplicateDialog({ source, onClose }: DuplicateDialogProps) {
  const { t } = useLingui();
  const duplicate = useDuplicateSystem();
  const [newId, setNewId] = useState(`${source.id}-copy`);
  const [newName, setNewName] = useState(t`${source.name} (copy)`);
  const idValid = isValidSystemId(newId);
  const canSubmit = idValid && newName.trim() !== '' && !duplicate.isPending;

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    duplicate.mutate(
      { id: source.id, newId, newName: newName.trim() },
      {
        onSuccess: (copy) => {
          toast.info(t`Created ${copy.name}`);
          onClose();
        },
      },
    );
  }

  return (
    <Modal
      size="sm"
      title={t`Duplicate ${source.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="submit" form="duplicate-form" className={goldButton} disabled={!canSubmit}>
            <Trans>Duplicate</Trans>
          </button>
          <button type="button" className={ghostButton} onClick={onClose}>
            <Trans>Cancel</Trans>
          </button>
        </>
      }
    >
      <form id="duplicate-form" className="flex flex-col gap-3" onSubmit={submit}>
        <div className="grid gap-1">
          <label htmlFor="duplicate-name" className={label}>
            <Trans>Name</Trans>
          </label>
          <input
            id="duplicate-name"
            className={textInput}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
        </div>
        <div className="grid gap-1">
          <label htmlFor="duplicate-id" className={label}>
            <Trans>Id</Trans>
          </label>
          <input
            id="duplicate-id"
            className={`${textInput} font-num`}
            value={newId}
            aria-invalid={!idValid}
            aria-describedby={idValid ? undefined : 'duplicate-id-error'}
            onChange={(e) => setNewId(e.target.value)}
          />
          {!idValid && (
            <p id="duplicate-id-error" role="alert" className="text-xs text-danger">
              <Trans>Use only letters, digits, - and _.</Trans>
            </p>
          )}
        </div>
        <ErrorAlert error={duplicate.error} />
      </form>
    </Modal>
  );
}
