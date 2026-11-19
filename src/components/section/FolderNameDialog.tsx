import { useLingui } from '@lingui/react/macro';
import { useState, type SubmitEvent } from 'react';
import { Modal } from '../Modal';
import { ghostButton, goldButton, label, textInput } from '../styles';

interface FolderNameDialogProps {
  title: string;
  confirmLabel: string;
  initialName?: string;
  onSubmit: (name: string) => void;
  onClose: () => void;
}

/** Small prompt for a folder name, used to create and rename folders. */
export function FolderNameDialog({
  title,
  confirmLabel,
  initialName = '',
  onSubmit,
  onClose,
}: FolderNameDialogProps) {
  const { t } = useLingui();
  const [name, setName] = useState(initialName);
  const trimmed = name.trim();

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (trimmed) onSubmit(trimmed);
  }

  return (
    <Modal
      size="sm"
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${ghostButton} ml-auto`} onClick={onClose}>
            {t`Cancel`}
          </button>
          <button type="submit" form="folder-name-form" className={goldButton} disabled={!trimmed}>
            {confirmLabel}
          </button>
        </>
      }
    >
      <form id="folder-name-form" onSubmit={submit} className="flex flex-col gap-1">
        <label htmlFor="folder-name" className={label}>{t`Folder name`}</label>
        <input
          id="folder-name"
          className={textInput}
          value={name}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      </form>
    </Modal>
  );
}
