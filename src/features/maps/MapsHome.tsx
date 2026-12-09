import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core';
import { useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { Map as MapIcon, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import type { MapKind } from '../../bindings';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { folderKeyboardCoordinates } from '../../components/section/folderKeyboard';
import { FolderTree } from '../../components/section/FolderTree';
import { GridList } from '../../components/section/GridList';
import { MoveDialog } from '../../components/section/MoveDialog';
import { goldButton } from '../../components/styles';
import { toast } from '../../components/toast-store';
import { useFolders, useMoveFolder } from '../entities/folders';
import { ancestorIds, folderMoveOnDrop, subtreeIds } from '../entities/folderTree';
import {
  useMapChanges,
  useMaps,
  useMoveMap,
  useRestoreWorldMap,
  useTrashMap,
  useWorldMapInTrash,
} from './api';
import { MapCard, type MapActions } from './MapCard';
import { MapDialog } from './MapDialog';
import type { MapSummary } from './types';
import { WorldMapBanner } from './WorldMapBanner';

type Dialog =
  | { kind: 'new'; mapKind: MapKind }
  | { kind: 'edit'; map: MapSummary }
  | { kind: 'move'; map: MapSummary }
  | { kind: 'delete'; map: MapSummary };

const isFolderDrag = (id: string | number) => String(id).startsWith('folder-drag:');

// Only folders are dragged here: they land on the folder row under the pointer, or the nearest gap.
const collisions: CollisionDetection = (args) => {
  const hit = args.pointerCoordinates ? pointerWithin(args) : [];
  return hit.length > 0 ? hit : closestCenter(args);
};

/** Map Mode home: the world map on top, then the other maps in folders. */
export function MapsHome() {
  const { t } = useLingui();
  const navigate = useNavigate();
  useMapChanges();
  const maps = useMaps().data ?? [];
  const folders = useFolders('map').data ?? [];
  const trashedWorld = useWorldMapInTrash().data ?? null;
  const [search, setSearch] = useState('');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const moveMap = useMoveMap();
  const moveFolder = useMoveFolder();
  const trashMap = useTrashMap();
  const restoreWorld = useRestoreWorldMap();

  const world = maps.find((m) => m.kind === 'world');
  const others = maps.filter((m) => m.kind === 'interactive');
  const needle = search.trim().toLowerCase();
  const inFolder = folderId ? subtreeIds(folders, folderId) : null;
  const shown = needle
    ? others.filter((m) => m.name.toLowerCase().includes(needle))
    : inFolder
      ? others.filter((m) => m.folderId && inFolder.has(m.folderId))
      : others;
  const revealed = needle
    ? ancestorIds(
        folders,
        shown.flatMap((m) => (m.folderId ? [m.folderId] : [])),
      )
    : new Set<string>();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: folderKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || !isFolderDrag(active.id)) return;
    const move = folderMoveOnDrop(
      folders,
      String(active.id).slice('folder-drag:'.length),
      String(over.id),
    );
    if (move) moveFolder.mutate(move);
  }

  const open = (map: MapSummary) =>
    void navigate({ to: '/campaign/map/$mapId', params: { mapId: map.id } });
  const actions: MapActions = {
    open,
    edit: (map) => setDialog({ kind: 'edit', map }),
    move: (map) => setDialog({ kind: 'move', map }),
    remove: (map) => setDialog({ kind: 'delete', map }),
  };

  async function confirmDelete(map: MapSummary) {
    setDialog(null);
    await trashMap.mutateAsync(map.id).then(
      () => toast.info(t`"${map.name}" moved to the Trash.`),
      () => {},
    );
  }

  const rootLabel = t`All maps`;
  return (
    <section aria-labelledby="map-home-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="map-home-title" className="flex items-center gap-3 text-xl">
          <MapIcon aria-hidden="true" size={20} className="text-gold" />
          {t`Map Mode`}
        </h2>
        <label className="flex min-w-48 flex-1 items-center gap-2 rounded-sm border border-border-subtle bg-surface-inset px-3 focus-within:border-gold focus-within:ring-1 focus-within:ring-gold sm:max-w-sm">
          <Search aria-hidden="true" size={16} className="text-text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t`Search maps`}
            aria-label={t`Search maps`}
            className="w-full bg-transparent py-2 placeholder:text-text-muted focus:outline-none"
          />
        </label>
        <button
          type="button"
          className={`${goldButton} ml-auto`}
          onClick={() => setDialog({ kind: 'new', mapKind: 'interactive' })}
        >
          <Plus aria-hidden="true" size={16} />
          {t`New map`}
        </button>
      </div>
      <WorldMapBanner
        world={world}
        trashedPlaceId={trashedWorld}
        actions={actions}
        onCreate={() => setDialog({ kind: 'new', mapKind: 'world' })}
        onRestore={(placeId) => restoreWorld.mutate(placeId)}
      />
      <DndContext sensors={sensors} collisionDetection={collisions} onDragEnd={onDragEnd}>
        <div className="grid gap-4 md:grid-cols-[16rem_minmax(0,1fr)]">
          <FolderTree
            scope="map"
            rootLabel={rootLabel}
            folders={folders}
            entities={others}
            selectedId={folderId}
            onSelect={setFolderId}
            revealed={revealed}
          />
          <div aria-label={t`Maps`} className="min-w-0">
            {shown.length === 0 ? (
              <p className="italic text-text-secondary">
                {needle ? t`No maps match your search.` : t`No maps yet.`}
              </p>
            ) : (
              <GridList
                items={shown}
                getKey={(m) => m.id}
                renderItem={(map) => <MapCard map={map} actions={actions} />}
              />
            )}
          </div>
        </div>
      </DndContext>
      {dialog?.kind === 'new' && (
        <MapDialog
          map={null}
          maps={maps}
          initialKind={dialog.mapKind}
          folderId={dialog.mapKind === 'world' ? null : folderId}
          onCreated={(created) => {
            setDialog(null);
            open(created);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'edit' && (
        <MapDialog map={dialog.map} maps={maps} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'move' && (
        <MoveDialog
          scope="map"
          rootLabel={rootLabel}
          entity={dialog.map}
          folders={folders}
          onClose={() => setDialog(null)}
          onMove={(target) => {
            moveMap.mutate({ id: dialog.map.id, folderId: target });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={t`Delete map?`}
          description={t`"${dialog.map.name}" and its Place will be moved to the Trash.`}
          confirmLabel={t`Delete map`}
          onConfirm={() => void confirmDelete(dialog.map)}
          onCancel={() => setDialog(null)}
        />
      )}
    </section>
  );
}
