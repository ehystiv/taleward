import { useLingui } from '@lingui/react/macro';
import { Check } from 'lucide-react';
import { Switch } from 'radix-ui';
import { useState, type ReactNode, type SubmitEvent } from 'react';
import type { EntityData, EntityInput, EntityType } from '../../bindings';
import type { Entity } from '../../features/entities/types';
import {
  useCreateEntity,
  useEntity,
  useSetFavorite,
  useUpdateEntity,
} from '../../features/entities/api';
import { docToText, textToDoc } from '../../features/entities/doc';
import { useFolders } from '../../features/entities/folders';
import { flattenFolders } from '../../features/entities/folderTree';
import { ConfirmDialog } from '../ConfirmDialog';
import { Modal } from '../Modal';
import { ghostButton, goldButton, label, textInput } from '../styles';
import { ImageField } from './ImageField';

interface EntityFormProps {
  type: EntityType;
  /** Lower-case name of one entry, e.g. "note". */
  singular: string;
  color: string;
  /** The entity to edit; null creates a new one. */
  entityId: string | null;
  /** Folder preselected for a new entity. */
  folderId: string | null;
  /** Type-specific data sent with the input; kept as is when editing. */
  data: EntityData;
  /** Type-specific fields below the description. */
  extras?: ReactNode;
  onClose: () => void;
}

interface Draft {
  name: string;
  folderId: string | null;
  favorite: boolean;
  imageAssetId: string | null;
  description: string;
}

const draftOf = (entity: Entity | null, folderId: string | null): Draft => ({
  name: entity?.name ?? '',
  folderId: entity ? entity.folderId : folderId,
  favorite: entity?.favorite ?? false,
  imageAssetId: entity?.imageAssetId ?? null,
  description: docToText(entity?.body),
});

const sameDraft = (a: Draft, b: Draft) =>
  a.name === b.name &&
  a.folderId === b.folderId &&
  a.favorite === b.favorite &&
  a.imageAssetId === b.imageAssetId &&
  a.description === b.description;

/** Loads the entity to edit, then shows the form. */
export function EntityForm(props: EntityFormProps) {
  const loaded = useEntity(props.entityId);
  if (props.entityId && !loaded.data) return null;
  return <FormBody {...props} entity={loaded.data ?? null} />;
}

function FormBody({
  type,
  singular,
  color,
  folderId,
  data,
  extras,
  entity,
  onClose,
}: EntityFormProps & { entity: Entity | null }) {
  const { t } = useLingui();
  const initial = draftOf(entity, folderId);
  const [draft, setDraft] = useState(initial);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const folders = useFolders(type).data ?? [];
  const create = useCreateEntity();
  const update = useUpdateEntity();
  const setFavorite = useSetFavorite();

  const dirty = !sameDraft(draft, initial);
  const canSave = draft.name.trim() !== '';
  const patch = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }));
  const requestClose = () => (dirty ? setConfirmingCancel(true) : onClose());

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    const input: EntityInput = {
      type,
      name: draft.name.trim(),
      imageAssetId: draft.imageAssetId,
      folderId: draft.folderId,
      body: draft.description.trim() === '' ? null : textToDoc(draft.description),
      data: entity?.data ?? data,
      links: entity?.links ?? [],
    };
    try {
      const saved = entity
        ? await update.mutateAsync({ id: entity.id, input })
        : await create.mutateAsync(input);
      // Favorite is not part of the input: it has its own command.
      if (draft.favorite !== saved.favorite) {
        await setFavorite.mutateAsync({ id: saved.id, favorite: draft.favorite });
      }
      onClose();
    } catch {
      // The mutation hooks already showed the error; keep the form open.
    }
  }

  return (
    <Modal
      size="xl"
      title={entity ? t`Edit ${singular}` : t`New ${singular}`}
      onClose={requestClose}
      footer={
        <>
          {dirty && <span className="mr-auto text-sm text-gold">{t`Unsaved changes`}</span>}
          <button
            type="button"
            className={`${ghostButton} ${dirty ? '' : 'ml-auto'}`}
            onClick={requestClose}
          >
            {t`Cancel`}
          </button>
          <button type="submit" form="entity-form" className={goldButton} disabled={!canSave}>
            <Check aria-hidden="true" size={16} />
            {t`Save`}
          </button>
        </>
      }
    >
      <form
        id="entity-form"
        onSubmit={(e) => void save(e)}
        className="grid gap-6 md:grid-cols-[minmax(0,1fr)_16rem_minmax(0,1fr)]"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="entity-name" className={label}>
              {t`Name`}
              <span aria-hidden="true" className="text-danger">
                {' '}
                *
              </span>
            </label>
            <input
              id="entity-name"
              className={textInput}
              value={draft.name}
              required
              autoComplete="off"
              onChange={(e) => patch({ name: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="entity-folder" className={label}>{t`Folder`}</label>
            <select
              id="entity-folder"
              className={textInput}
              value={draft.folderId ?? ''}
              onChange={(e) => patch({ folderId: e.target.value || null })}
            >
              <option value="">{t`No folder`}</option>
              {flattenFolders(folders).map(({ folder, path }) => (
                <option key={folder.id} value={folder.id}>
                  {path.join(' › ')}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <Switch.Root
              id="entity-favorite"
              checked={draft.favorite}
              onCheckedChange={(favorite) => patch({ favorite })}
              className="h-5 w-9 rounded-full border border-border-subtle bg-surface-inset data-[state=checked]:border-gold data-[state=checked]:bg-gold-solid"
            >
              <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-text transition-transform data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-surface-deep" />
            </Switch.Root>
            <label htmlFor="entity-favorite">{t`Favorite`}</label>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className={label}>{t`Image`}</span>
          <ImageField
            value={draft.imageAssetId}
            color={color}
            onChange={(imageAssetId) => patch({ imageAssetId })}
          />
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="entity-description" className={label}>{t`Description`}</label>
            <textarea
              id="entity-description"
              rows={8}
              className={textInput}
              value={draft.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </div>
          {extras}
        </div>
      </form>
      {confirmingCancel && (
        <ConfirmDialog
          title={t`Discard changes?`}
          description={t`Your changes to this ${singular} have not been saved.`}
          confirmLabel={t`Discard`}
          onConfirm={onClose}
          onCancel={() => setConfirmingCancel(false)}
        />
      )}
    </Modal>
  );
}
