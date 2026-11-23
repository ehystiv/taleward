import { useLingui } from '@lingui/react/macro';
import { Check, FolderInput, FolderPlus } from 'lucide-react';
import { useState } from 'react';
import type { Folder } from '../../features/entities/types';
import { useCreateFolder } from '../../features/entities/folders';
import { flattenFolders } from '../../features/entities/folderTree';
import { Modal } from '../Modal';
import { ghostButton, goldButton } from '../styles';
import { FolderNameDialog } from './FolderNameDialog';

interface MoveDialogProps {
  scope: string;
  rootLabel: string;
  /** Anything with a name and a folder: an entity or a map. */
  entity: { name: string; folderId: string | null };
  folders: Folder[];
  onMove: (folderId: string | null) => void;
  onClose: () => void;
}

/** Picks the destination folder of an entity; folders can be created on the way. */
export function MoveDialog({
  scope,
  rootLabel,
  entity,
  folders,
  onMove,
  onClose,
}: MoveDialogProps) {
  const { t } = useLingui();
  const [choice, setChoice] = useState<string | null>(entity.folderId);
  const [naming, setNaming] = useState(false);
  const createFolder = useCreateFolder();

  async function createHere(name: string) {
    setNaming(false);
    const created = await createFolder
      .mutateAsync({ scope, name, parentId: choice })
      .catch(() => null);
    if (created) setChoice(created.id);
  }

  const options = [
    { id: null, name: rootLabel, depth: 0 },
    ...flattenFolders(folders).map((n) => ({
      id: n.folder.id,
      name: n.folder.name,
      depth: n.depth + 1,
    })),
  ];

  return (
    <Modal
      size="sm"
      title={t`Move to folder`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${ghostButton} ml-auto`} onClick={onClose}>
            {t`Cancel`}
          </button>
          <button type="button" className={goldButton} onClick={() => onMove(choice)}>
            <FolderInput aria-hidden="true" size={16} />
            {t`Move`}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>{t`Moving ${entity.name}`}</p>
        <div role="radiogroup" aria-label={t`Destination folder`} className="flex flex-col gap-0.5">
          {options.map((o) => (
            <button
              key={o.id ?? 'root'}
              type="button"
              role="radio"
              aria-checked={choice === o.id}
              onClick={() => setChoice(o.id)}
              style={{ paddingLeft: 8 + o.depth * 16 }}
              className={`flex items-center gap-2 rounded-sm py-1.5 pr-2 text-left hover:bg-active-bg ${
                choice === o.id ? 'bg-active-bg text-gold-light' : ''
              }`}
            >
              <span className="grid size-4 place-items-center rounded-full border border-border-subtle">
                {choice === o.id && <Check aria-hidden="true" size={12} />}
              </span>
              {o.name}
            </button>
          ))}
        </div>
        <button type="button" className={ghostButton} onClick={() => setNaming(true)}>
          <FolderPlus aria-hidden="true" size={16} />
          {t`New folder`}
        </button>
      </div>
      {naming && (
        <FolderNameDialog
          title={t`New folder`}
          confirmLabel={t`Create`}
          onSubmit={(name) => void createHere(name)}
          onClose={() => setNaming(false)}
        />
      )}
    </Modal>
  );
}
