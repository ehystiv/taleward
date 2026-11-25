import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { PackMeta, PackSelection } from '../../../bindings';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { Modal } from '../../../components/Modal';
import { ghostButton, goldButton, hint, label, textInput } from '../../../components/styles';
import { toast } from '../../../components/toast-store';
import { watchAutosaves } from '../../entities/autosave';
import { pickSavePath } from '../../start/pickFile';
import { useExportPack, usePackExportPreview } from './api';
import { PackSections, type PackPicks } from './PackSections';

const MAX_FIELD_CHARS = 120;
const FORBIDDEN_IN_FILE_NAMES = /[\\/:*?"<>|]/g;

function selectionOf(picks: PackPicks): PackSelection {
  const ids = (scope: string) => [...(picks[scope] ?? [])];
  const entityIds = Object.keys(picks)
    .filter((scope) => scope !== 'map')
    .flatMap(ids);
  return { entityIds, mapIds: ids('map') };
}

function Field(props: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className={label}>{props.name}</span>
      <input
        className={textInput}
        aria-label={props.name}
        maxLength={MAX_FIELD_CHARS}
        value={props.value}
        placeholder={props.placeholder}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}

/** Picks what goes into a content pack, then asks where to save it. */
export function ExportPackDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const [meta, setMeta] = useState<PackMeta>({
    name: '',
    version: '1.0.0',
    author: '',
    license: '',
  });
  const [picks, setPicks] = useState<PackPicks>({});
  const exporting = useExportPack();
  const selection = selectionOf(picks);
  const picked = selection.entityIds.length + selection.mapIds.length;
  const previewQuery = usePackExportPreview(selection, picked > 0);
  // Counts of an earlier selection must not stay once nothing is ticked.
  const preview = picked > 0 ? previewQuery.data : undefined;
  const [saving, setSaving] = useState(false);
  const busy = saving || exporting.isPending;
  const set = (key: keyof PackMeta) => (value: string) => setMeta({ ...meta, [key]: value });
  const ready = meta.name.trim() !== '' && meta.version.trim() !== '' && picked > 0 && !busy;

  async function save() {
    setSaving(true);
    try {
      // Text still waiting to be saved must be in the campaign before it is read.
      if (!(await watchAutosaves(queryClient)())) {
        toast.error(t`Some changes could not be saved, so nothing was exported. Try again.`);
        return;
      }
      const fileName = `${meta.name.trim().replace(FORBIDDEN_IN_FILE_NAMES, '-')}.taleward-pack.zip`;
      const dest = await pickSavePath(fileName, t`Content pack`, 'zip');
      if (!dest) return;
      exporting.mutate({ meta, selection, dest }, { onSuccess: onClose });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={t`Export a content pack`}
      size="md"
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <span className="font-num text-sm text-text-secondary" aria-live="polite">
            {preview && (
              <Trans>
                <Plural value={preview.entities} one="# entry" other="# entries" /> ·{' '}
                <Plural value={preview.maps} one="# map" other="# maps" /> ·{' '}
                <Plural value={preview.images} one="# image" other="# images" />
              </Trans>
            )}
          </span>
          <button
            type="button"
            className={`${ghostButton} ml-auto`}
            disabled={busy}
            onClick={onClose}
          >
            <Trans>Cancel</Trans>
          </button>
          <button type="button" className={goldButton} disabled={!ready} onClick={save}>
            <Trans>Export…</Trans>
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 max-[560px]:grid-cols-1">
          <Field name={t`Name`} value={meta.name} onChange={set('name')} />
          <Field name={t`Version`} value={meta.version} onChange={set('version')} />
          <Field name={t`Author`} value={meta.author} onChange={set('author')} />
          <Field
            name={t`License`}
            value={meta.license}
            placeholder={t`e.g. CC-BY-4.0`}
            onChange={set('license')}
          />
        </div>
        <PackSections
          picks={picks}
          onPick={(scope, next) => setPicks({ ...picks, [scope]: next })}
        />
        {preview && (preview.addedPlaces > 0 || preview.plainMentions > 0) && (
          <p className={hint}>
            {preview.addedPlaces > 0 && (
              <Trans>
                Also added: <Plural value={preview.addedPlaces} one="# place" other="# places" />{' '}
                that the ticked maps belong to.{' '}
              </Trans>
            )}
            {preview.plainMentions > 0 && (
              <Trans>
                <Plural
                  value={preview.plainMentions}
                  one="# mention of an entry left out becomes plain text."
                  other="# mentions of entries left out become plain text."
                />
              </Trans>
            )}
          </p>
        )}
        <ErrorAlert error={previewQuery.error ?? exporting.error} />
      </div>
    </Modal>
  );
}
