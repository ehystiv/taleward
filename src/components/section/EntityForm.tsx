import { useLingui } from '@lingui/react/macro';
import { useBlocker } from '@tanstack/react-router';
import { Check } from 'lucide-react';
import { Switch } from 'radix-ui';
import { useState, type ReactNode, type SubmitEvent } from 'react';
import type { Doc, EntityData, EntityInput, EntityLink, EntityType } from '../../bindings';
import type { Entity } from '../../features/entities/types';
import { useCreateEntity, useEntity, useUpdateEntity } from '../../features/entities/api';
import { useFlusher } from '../../features/entities/autosave';
import { useFolders } from '../../features/entities/folders';
import { flattenFolders } from '../../features/entities/folderTree';
import { RichTextEditor } from '../../editor/RichTextEditor';
import { ConfirmDialog } from '../ConfirmDialog';
import { Modal } from '../Modal';
import { ghostButton, goldButton, label, textInput } from '../styles';
import { Select } from '../Select';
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
  /** Type-specific state: its fields, validity and the `data` and `links` to save. */
  useTypeForm?: UseTypeForm;
  /** Replaces the default create/update, e.g. to create a faction member or a sub-quest. */
  onSave?: (input: EntityInput) => Promise<unknown>;
  onClose: () => void;
}

export interface TypeForm {
  /** Column 1, below the shared fields. */
  fields: ReactNode;
  /** Column 3, below the description. */
  extras: ReactNode;
  valid: boolean;
  dirty: boolean;
  value: { data: EntityData; links: EntityLink[] };
  /** Replaces the default create/update, e.g. to save a relation that lives outside the entity. */
  save?: (input: EntityInput) => Promise<unknown>;
}

/** Called once per form render, with the entity being edited (null when creating). */
export type UseTypeForm = (entity: Entity | null) => TypeForm | null;

interface Draft {
  name: string;
  folderId: string | null;
  favorite: boolean;
  imageAssetId: string | null;
  /** Compared by reference: only a user edit produces a new document. */
  description: Doc | null;
}

const useNoTypeForm: UseTypeForm = () => null;

const draftOf = (entity: Entity | null, folderId: string | null): Draft => ({
  name: entity?.name ?? '',
  folderId: entity ? entity.folderId : folderId,
  favorite: entity?.favorite ?? false,
  imageAssetId: entity?.imageAssetId ?? null,
  description: entity?.body ?? null,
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
  useTypeForm,
  onSave,
  entity,
  onClose,
}: EntityFormProps & { entity: Entity | null }) {
  const { t } = useLingui();
  const typeForm = (useTypeForm ?? useNoTypeForm)(entity);
  const initial = draftOf(entity, folderId);
  const [draft, setDraft] = useState(initial);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const folders = useFolders(type).data ?? [];
  const create = useCreateEntity();
  const update = useUpdateEntity();

  const dirty = !sameDraft(draft, initial) || (typeForm?.dirty ?? false);
  useFlusher(() => !dirty);
  // Sidebar links, Settings links and browser back all go through the router.
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });
  const canSave = draft.name.trim() !== '' && (typeForm?.valid ?? true);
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
      favorite: draft.favorite,
      body: draft.description,
      data: typeForm?.value.data ?? entity?.data ?? data,
      links: typeForm?.value.links ?? entity?.links ?? [],
    };
    try {
      const save =
        typeForm?.save ??
        onSave ??
        (entity
          ? (i: EntityInput) => update.mutateAsync({ id: entity.id, input: i })
          : create.mutateAsync);
      await save(input);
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
          {!canSave && (
            <span className="text-sm text-text-muted">
              {draft.name.trim() === '' ? t`A name is required.` : t`Fix the marked fields.`}
            </span>
          )}
        </>
      }
    >
      <form
        id="entity-form"
        onSubmit={(e) => void save(e)}
        className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_16rem_minmax(0,1fr)]"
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
            <Select
              id="entity-folder"
              value={draft.folderId ?? ''}
              onChange={(v) => patch({ folderId: v || null })}
              options={[
                { value: '', label: t`No folder` },
                ...flattenFolders(folders).map(({ folder, path }) => ({
                  value: folder.id,
                  label: path.join(' › '),
                })),
              ]}
            />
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
          {typeForm?.fields}
        </div>
        <div className="flex flex-col gap-2 md:order-first md:row-span-2 xl:order-none xl:row-span-1">
          <span className={label}>{t`Image`}</span>
          <ImageField
            value={draft.imageAssetId}
            color={color}
            onChange={(imageAssetId) => patch({ imageAssetId })}
          />
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span id="entity-description" className={label}>{t`Description`}</span>
            <RichTextEditor
              value={entity?.body ?? null}
              labelledBy="entity-description"
              excludeId={entity?.id}
              onChange={(description) => patch({ description })}
            />
          </div>
          {extras}
          {typeForm?.extras}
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
      {blocker.status === 'blocked' && (
        <ConfirmDialog
          title={t`Discard unsaved changes?`}
          description={t`Your changes to this ${singular} have not been saved.`}
          confirmLabel={t`Discard`}
          cancelLabel={t`Keep editing`}
          onConfirm={blocker.proceed}
          onCancel={blocker.reset}
        />
      )}
    </Modal>
  );
}
