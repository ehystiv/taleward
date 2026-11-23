import { useLingui } from '@lingui/react/macro';
import { Globe, Images, Link2, Map as MapIcon, Plus, Upload } from 'lucide-react';
import { RadioGroup, Switch } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import type { MapKind } from '../../bindings';
import { Modal } from '../../components/Modal';
import { CollectionDialog } from '../../components/section/CollectionDialog';
import { useReuseNotice } from '../../components/section/useReuseNotice';
import { ghostButton, goldButton, label, textInput } from '../../components/styles';
import { thumbUrl, useImportImages } from '../entities/assets';
import { useEntities } from '../entities/api';
import { useFolders } from '../entities/folders';
import { flattenFolders } from '../entities/folderTree';
import { pickImages } from '../entities/pickImages';
import type { Asset } from '../entities/types';
import { useCreateMap, useUpdateMap, useWorldMapInTrash } from './api';
import type { GameMap, MapSummary } from './types';

interface MapDialogProps {
  /** The map being edited; null creates one. */
  map: MapSummary | null;
  /** Every live map: it tells whether the world map is taken and which Places are free. */
  maps: MapSummary[];
  initialKind?: MapKind;
  /** Folder preselected for a new map. */
  folderId?: string | null;
  onCreated?: (map: GameMap) => void;
  onClose: () => void;
}

type PlaceMode = 'new' | 'existing';

const radioItem =
  'flex flex-1 flex-col gap-0.5 rounded-sm border border-border-subtle p-3 text-left data-[state=checked]:border-gold data-[state=checked]:bg-active-bg disabled:cursor-not-allowed disabled:opacity-50';

function Field({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={label}>
        {title}
      </label>
      {children}
    </div>
  );
}

/** Creates a map, or edits the name, kind, combat flag and folder of an existing one. */
export function MapDialog({
  map,
  maps,
  initialKind = 'interactive',
  folderId = null,
  onCreated,
  onClose,
}: MapDialogProps) {
  const { t } = useLingui();
  const editing = map !== null;
  const places = useEntities('place').data ?? [];
  const folders = useFolders('map').data ?? [];
  const trashedWorld = useWorldMapInTrash().data ?? null;
  const create = useCreateMap();
  const update = useUpdateMap();
  const importImages = useImportImages();
  const noticeIfReused = useReuseNotice();

  const [asset, setAsset] = useState<Asset | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [name, setName] = useState(map?.name ?? '');
  const [kind, setKind] = useState<MapKind>(map?.kind ?? initialKind);
  const [isCombat, setIsCombat] = useState(map?.isCombat ?? false);
  const [placeMode, setPlaceMode] = useState<PlaceMode>('new');
  const [placeId, setPlaceId] = useState('');
  const [folder, setFolder] = useState<string | null>(map ? map.folderId : folderId);

  const otherWorld = maps.find((m) => m.kind === 'world' && m.id !== map?.id);
  const worldTaken = otherWorld !== undefined || trashedWorld !== null;
  const freePlaces = places.filter((p) => !maps.some((m) => m.placeId === p.id));
  const existing = !editing && placeMode === 'existing';
  const place = freePlaces.find((p) => p.id === placeId);
  const shownName = existing ? (place?.name ?? '') : name;
  const ready = editing
    ? name.trim() !== ''
    : asset !== null && (existing ? place !== undefined : name.trim() !== '');
  const pending = create.isPending || update.isPending;

  async function upload() {
    const [path] = await pickImages(false);
    if (!path) return;
    const imported = await importImages.mutateAsync([path]).catch(() => []);
    noticeIfReused(imported);
    if (imported[0]) setAsset(imported[0].asset);
  }

  function chooseKind(next: MapKind) {
    setKind(next);
    if (next === 'world') setIsCombat(false);
  }

  async function save() {
    const folderId = kind === 'world' ? null : folder;
    if (map) {
      const saved = await update
        .mutateAsync({ id: map.id, input: { name: name.trim(), kind, isCombat, folderId } })
        .catch(() => null);
      if (saved) onClose();
      return;
    }
    if (!asset) return;
    const created = await create
      .mutateAsync({
        imageAssetId: asset.id,
        name: existing ? null : name.trim(),
        placeId: existing ? placeId : null,
        kind,
        isCombat,
        folderId,
      })
      .catch(() => null);
    if (created) onCreated?.(created);
  }

  const seg = (active: boolean) =>
    `inline-flex items-center gap-2 rounded-sm border px-3 py-1.5 text-sm ${
      active
        ? 'border-gold bg-active-bg text-gold-light'
        : 'border-border-subtle text-text-secondary'
    }`;

  return (
    <Modal
      size="sm"
      title={editing ? t`Edit map` : t`New map`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${ghostButton} ml-auto`} onClick={onClose}>
            {t`Cancel`}
          </button>
          <button
            type="button"
            className={goldButton}
            disabled={!ready || pending}
            onClick={() => void save()}
          >
            {editing ? t`Save` : t`Create map`}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {!editing && (
          <div className="flex items-center gap-3">
            <div className="grid aspect-[4/3] w-32 shrink-0 place-items-center overflow-hidden rounded-sm border border-border-subtle bg-surface-inset">
              {asset && (
                <img
                  src={thumbUrl(asset)}
                  alt={t`Selected image`}
                  className="size-full object-cover"
                />
              )}
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-2">
                <button type="button" className={ghostButton} onClick={() => void upload()}>
                  <Upload aria-hidden="true" size={16} />
                  {t`Upload image`}
                </button>
                <button type="button" className={ghostButton} onClick={() => setBrowsing(true)}>
                  <Images aria-hidden="true" size={16} />
                  {t`Collection`}
                </button>
              </div>
              <small className="font-num text-text-muted">
                {asset
                  ? `${asset.fileName} · ${asset.width ?? '?'} × ${asset.height ?? '?'} px`
                  : t`Choose the map image.`}
              </small>
            </div>
          </div>
        )}
        <Field id="map-name" title={t`Name`}>
          <input
            id="map-name"
            className={textInput}
            value={shownName}
            disabled={existing}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field title={t`Kind`}>
          <RadioGroup.Root
            aria-label={t`Kind`}
            value={kind}
            onValueChange={(value) => chooseKind(value as MapKind)}
            className="flex gap-2"
          >
            <RadioGroup.Item value="interactive" className={radioItem}>
              <b className="inline-flex items-center gap-2 font-display">
                <MapIcon aria-hidden="true" size={16} />
                {t`Map`}
              </b>
              <small className="text-text-muted">{t`A region, town or dungeon.`}</small>
            </RadioGroup.Item>
            <RadioGroup.Item value="world" disabled={worldTaken} className={radioItem}>
              <b className="inline-flex items-center gap-2 font-display">
                <Globe aria-hidden="true" size={16} />
                {t`World map`}
              </b>
              <small className="text-text-muted">
                {otherWorld
                  ? t`Already set: ${otherWorld.name}.`
                  : trashedWorld
                    ? t`The world map is in the Trash. Restore it first.`
                    : t`The big picture of your setting.`}
              </small>
            </RadioGroup.Item>
          </RadioGroup.Root>
        </Field>
        <div className="flex items-center gap-3">
          <Switch.Root
            id="map-combat"
            checked={isCombat}
            disabled={kind === 'world'}
            onCheckedChange={setIsCombat}
            className="h-5 w-9 rounded-full border border-border-subtle bg-surface-inset disabled:opacity-50 data-[state=checked]:border-gold data-[state=checked]:bg-gold-solid"
          >
            <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-text transition-transform data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-surface-deep" />
          </Switch.Root>
          <label htmlFor="map-combat">{t`Combat map`}</label>
        </div>
        {!editing && (
          <Field title={t`Place`}>
            <div role="group" aria-label={t`Place`} className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={placeMode === 'new'}
                className={seg(placeMode === 'new')}
                onClick={() => setPlaceMode('new')}
              >
                <Plus aria-hidden="true" size={14} />
                {t`New place`}
              </button>
              <button
                type="button"
                aria-pressed={placeMode === 'existing'}
                className={seg(placeMode === 'existing')}
                onClick={() => setPlaceMode('existing')}
              >
                <Link2 aria-hidden="true" size={14} />
                {t`Existing place`}
              </button>
            </div>
            {existing && (
              <select
                aria-label={t`Existing place`}
                className={textInput}
                value={placeId}
                onChange={(e) => setPlaceId(e.target.value)}
              >
                <option value="">
                  {freePlaces.length === 0 ? t`No places without a map` : t`Choose a place`}
                </option>
                {freePlaces.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        {kind === 'interactive' && (
          <Field id="map-folder" title={t`Folder`}>
            <select
              id="map-folder"
              className={textInput}
              value={folder ?? ''}
              onChange={(e) => setFolder(e.target.value || null)}
            >
              <option value="">{t`No folder`}</option>
              {flattenFolders(folders).map(({ folder: f, path }) => (
                <option key={f.id} value={f.id}>
                  {path.join(' › ')}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {browsing && (
        <CollectionDialog
          selectedId={asset?.id ?? null}
          onClose={() => setBrowsing(false)}
          onUse={(picked) => {
            setAsset(picked);
            setBrowsing(false);
          }}
        />
      )}
    </Modal>
  );
}
