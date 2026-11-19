import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useLingui } from '@lingui/react/macro';
import { Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { EntityData, EntityType } from '../../bindings';
import type { EntitySummary } from '../../features/entities/types';
import {
  useDuplicateEntity,
  useEntities,
  useMoveEntity,
  useSetFavorite,
  useTrashEntity,
} from '../../features/entities/api';
import { useFolders } from '../../features/entities/folders';
import { ancestorIds, flattenFolders, subtreeIds } from '../../features/entities/folderTree';
import { toast } from '../toast-store';
import type { LucideIcon } from 'lucide-react';
import { CardGrid } from './CardGrid';
import { EntityForm } from './EntityForm';
import { EntityModal } from './EntityModal';
import { EntityTable } from './EntityTable';
import { FolderTree, folderDropId } from './FolderTree';
import { MoveDialog } from './MoveDialog';
import { isReorderable, placementAfterDrop } from './reorder';
import { SectionToolbar, type SectionView } from './SectionToolbar';
import type { EntityActions, RenderSheet, TableColumn } from './types';

export interface SectionPageProps {
  type: EntityType;
  /** Plural title, e.g. "Notes". */
  title: string;
  /** Lower-case name of one entry, e.g. "note". */
  singular: string;
  /** CSS color of the category. */
  color: string;
  Icon: LucideIcon;
  emptyText: string;
  /** `folderPath` is the folder as "A › B", or null at the root. */
  renderCardMeta: (entity: EntitySummary, folderPath: string | null) => ReactNode;
  /** Columns between Name and Favorite in the table view. */
  columns: TableColumn[];
  renderSheet: RenderSheet;
  /** Type-specific `data` of a new entity. */
  newData: EntityData;
  /** Type-specific fields of the form. */
  renderFormExtras?: () => ReactNode;
}

const FOLDER_PREFIX = 'folder:';

// Dropping on a folder row wins; otherwise the nearest card decides the order.
const collisions: CollisionDetection = (args) => {
  const folderHit = args.pointerCoordinates
    ? pointerWithin(args).find((c) => String(c.id).startsWith(FOLDER_PREFIX))
    : undefined;
  if (folderHit) return [folderHit];
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter(
      (c) => !String(c.id).startsWith(FOLDER_PREFIX),
    ),
  });
};

export function SectionPage(props: SectionPageProps) {
  const { type, title, singular, color, Icon, emptyText, columns, renderSheet } = props;
  const { t } = useLingui();
  const entities = useEntities(type).data ?? [];
  const folders = useFolders(type).data ?? [];
  const [view, setView] = useState<SectionView>('grid');
  const [search, setSearch] = useState('');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [form, setForm] = useState<{ entityId: string | null } | null>(null);
  const [moving, setMoving] = useState<EntitySummary | null>(null);

  const duplicate = useDuplicateEntity();
  const favorite = useSetFavorite();
  const move = useMoveEntity();
  const trash = useTrashEntity();

  const needle = search.trim().toLowerCase();
  const searching = needle !== '';
  const inFolder = folderId ? subtreeIds(folders, folderId) : null;
  const list = searching
    ? entities.filter((e) => e.name.toLowerCase().includes(needle))
    : inFolder
      ? entities.filter((e) => e.folderId && inFolder.has(e.folderId))
      : entities;
  const revealed = searching
    ? ancestorIds(
        folders,
        list.flatMap((e) => (e.folderId ? [e.folderId] : [])),
      )
    : new Set<string>();
  const reorderable = !searching && view === 'grid' && list.length > 1 && isReorderable(list);

  const paths = new Map(flattenFolders(folders).map((n) => [n.folder.id, n.path.join(' › ')]));
  const folderPath = (e: EntitySummary) => (e.folderId ? (paths.get(e.folderId) ?? null) : null);
  const rootLabel = t`All ${title}`;

  const actions: EntityActions = {
    open: (e) => setSheetId(e.id),
    edit: (e) => {
      setSheetId(null);
      setForm({ entityId: e.id });
    },
    move: (e) => {
      setSheetId(null);
      setMoving(e);
    },
    duplicate: (e) => duplicate.mutate(e.id),
    remove: async (e) => {
      setSheetId(null);
      await trash.mutateAsync(e.id).then(
        () => toast.info(t`"${e.name}" moved to the Trash.`),
        () => {},
      );
    },
    toggleFavorite: (e) => favorite.mutate({ id: e.id, favorite: !e.favorite }),
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over) return;
    const id = String(active.id);
    const overId = String(over.id);
    if (overId.startsWith(FOLDER_PREFIX)) {
      const target = overId.slice(FOLDER_PREFIX.length);
      move.mutate({ id, folderId: target === 'root' ? null : target });
      return;
    }
    const placement = placementAfterDrop(list, id, overId);
    if (placement) move.mutate({ id, ...placement });
  }

  const nameOf = (id: string | number) => {
    const key = String(id);
    if (key === folderDropId(null)) return rootLabel;
    if (key.startsWith(FOLDER_PREFIX)) return paths.get(key.slice(FOLDER_PREFIX.length)) ?? key;
    return entities.find((e) => e.id === key)?.name ?? key;
  };
  const announcements = {
    onDragStart: ({ active }: { active: { id: string | number } }) =>
      t`Picked up ${nameOf(active.id)}.`,
    onDragOver: ({
      active,
      over,
    }: {
      active: { id: string | number };
      over: { id: string | number } | null;
    }) => (over ? t`${nameOf(active.id)} is over ${nameOf(over.id)}.` : undefined),
    onDragEnd: ({
      active,
      over,
    }: {
      active: { id: string | number };
      over: { id: string | number } | null;
    }) =>
      over
        ? t`${nameOf(active.id)} was dropped on ${nameOf(over.id)}.`
        : t`${nameOf(active.id)} was dropped.`,
    onDragCancel: ({ active }: { active: { id: string | number } }) =>
      t`Moving ${nameOf(active.id)} was cancelled.`,
  };

  return (
    <section aria-labelledby="section-title" className="flex flex-col gap-4">
      <SectionToolbar
        title={title}
        Icon={Icon}
        color={color}
        total={entities.length}
        search={search}
        onSearch={setSearch}
        view={view}
        onView={setView}
        reorderable={reorderable}
      />
      <DndContext
        sensors={sensors}
        collisionDetection={collisions}
        onDragEnd={onDragEnd}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable: t`To pick up a card, press space or enter. Use the arrow keys to move it, space or enter to drop it, escape to cancel.`,
          },
        }}
      >
        <div className="grid gap-4 md:grid-cols-[16rem_minmax(0,1fr)]">
          <FolderTree
            scope={type}
            rootLabel={rootLabel}
            folders={folders}
            entities={entities}
            selectedId={folderId}
            onSelect={setFolderId}
            revealed={revealed}
          />
          <div aria-label={title} className="min-w-0">
            {list.length === 0 ? (
              <p className="italic text-text-secondary">
                {searching ? t`No ${title} match your search.` : emptyText}
              </p>
            ) : view === 'grid' ? (
              <CardGrid
                entities={list}
                color={color}
                renderMeta={(e) => props.renderCardMeta(e, folderPath(e))}
                actions={actions}
                reorderable={reorderable}
              />
            ) : (
              <EntityTable
                entities={list}
                columns={columns}
                actions={actions}
                label={t`${title} table`}
                folderPath={folderPath}
              />
            )}
          </div>
        </div>
      </DndContext>
      <button
        type="button"
        aria-label={t`New ${singular}`}
        onClick={() => setForm({ entityId: null })}
        className="fixed bottom-14 right-6 z-30 grid size-14 place-items-center rounded-full bg-gold-solid text-surface-deep shadow-xl hover:brightness-110"
      >
        <Plus aria-hidden="true" size={26} />
      </button>
      {sheetId && (
        <EntityModal
          entities={list}
          id={sheetId}
          singular={singular}
          actions={actions}
          renderSheet={renderSheet}
          folderPath={folderPath}
          onNavigate={setSheetId}
          onClose={() => setSheetId(null)}
        />
      )}
      {form && (
        <EntityForm
          type={type}
          singular={singular}
          color={color}
          entityId={form.entityId}
          folderId={folderId}
          data={props.newData}
          extras={props.renderFormExtras?.()}
          onClose={() => setForm(null)}
        />
      )}
      {moving && (
        <MoveDialog
          scope={type}
          rootLabel={rootLabel}
          entity={moving}
          folders={folders}
          onClose={() => setMoving(null)}
          onMove={(target) => {
            move.mutate({ id: moving.id, folderId: target });
            setMoving(null);
          }}
        />
      )}
    </section>
  );
}
