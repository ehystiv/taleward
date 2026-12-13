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
import { useNavigate, useSearch } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { EntityData, EntityInput, EntityType } from '../../bindings';
import type { EntitySummary } from '../../features/entities/types';
import {
  useDuplicateEntity,
  useEntities,
  useMoveEntity,
  useSetFavorite,
  useTrashEntity,
} from '../../features/entities/api';
import { useFolders, useMoveFolder } from '../../features/entities/folders';
import {
  ancestorIds,
  flattenFolders,
  folderMoveOnDrop,
  subtreeIds,
} from '../../features/entities/folderTree';
import { toast } from '../toast-store';
import type { LucideIcon } from 'lucide-react';
import { CardGrid } from './CardGrid';
import { EntityForm, type UseTypeForm } from './EntityForm';
import { EntityModal } from './EntityModal';
import { EntityTable } from './EntityTable';
import { folderKeyboardCoordinates } from './folderKeyboard';
import { FolderTree } from './FolderTree';
import { MoveDialog } from './MoveDialog';
import { isReorderable, placementAfterDrop } from './reorder';
import { SectionApiContext } from './SectionApi';
import { SectionToolbar, type ExtraView, type SectionView } from './SectionToolbar';
import { useSectionShortcuts } from './useSectionShortcuts';
import { inTab, SectionTabs, type TabsConfig } from './SectionTabs';
import type { EntityActions, RenderSheet, SectionApi, TableColumn } from './types';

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
  /** An extra action in the card's action row, styled like Edit and Move. */
  renderCardAction?: (entity: EntitySummary) => ReactNode;
  /** Columns between Name and Favorite in the table view. */
  columns: TableColumn[];
  renderSheet: RenderSheet;
  /** Type-specific `data` of a new entity. */
  newData: EntityData;
  /** Type-specific fields of the form. */
  renderFormExtras?: () => ReactNode;
  /** Type-specific form state, for types whose `data` or links the form edits. */
  useTypeForm?: UseTypeForm;
  /** The section's own list; it replaces the card grid and the table and is the default view. */
  renderList?: (
    entities: EntitySummary[],
    actions: EntityActions,
    folderPath: (entity: EntitySummary) => string | null,
  ) => ReactNode;
  /** Tabs that split the list, e.g. by status. */
  tabs?: TabsConfig;
  /** Shown under the tab strip for the open tab, e.g. a summary. */
  renderTabHeader?: (tab: string) => ReactNode;
  /** A third view that replaces the folders and the list. */
  extraView?: ExtraView & { render: () => ReactNode };
  /** Dialogs of the section; rendered inside the page so they can use `useSectionApi`. */
  extras?: ReactNode;
}

const isFolderDrop = (id: string | number) => String(id).startsWith('folder');
const isFolderDrag = (id: string | number) => String(id).startsWith('folder-drag:');

// A dragged folder lands on folder rows and gaps. A dragged card lands on a folder row
// when the pointer is over one; otherwise the nearest card decides the order.
const collisions: CollisionDetection = (args) => {
  const folderDrops = args.droppableContainers.filter(
    (c) => isFolderDrop(c.id) && !isFolderDrag(c.id),
  );
  if (isFolderDrag(args.active.id)) {
    const hit = args.pointerCoordinates
      ? pointerWithin({ ...args, droppableContainers: folderDrops })
      : [];
    return hit.length > 0 ? hit : closestCenter({ ...args, droppableContainers: folderDrops });
  }
  const folderHit = args.pointerCoordinates
    ? pointerWithin({ ...args, droppableContainers: folderDrops }).find((c) =>
        String(c.id).startsWith('folder:'),
      )
    : undefined;
  if (folderHit) return [folderHit];
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter((c) => !isFolderDrop(c.id)),
  });
};

export function SectionPage(props: SectionPageProps) {
  const { type, title, singular, color, Icon, emptyText, columns, renderSheet } = props;
  const { t } = useLingui();
  const entities = useEntities(type).data ?? [];
  const folders = useFolders(type).data ?? [];
  const [view, setView] = useState<SectionView>(props.renderList ? 'list' : 'grid');
  const [search, setSearch] = useState('');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const { open, new: create } = useSearch({ strict: false });
  const [seenOpen, setSeenOpen] = useState<string | undefined>();
  const [seenCreate, setSeenCreate] = useState<boolean | undefined>();
  const [form, setForm] = useState<{
    entityId: string | null;
    onSave?: (input: EntityInput) => Promise<unknown>;
  } | null>(null);
  const navigate = useNavigate();
  const searchInput = useRef<HTMLInputElement>(null);
  const startNew = () => setForm({ entityId: null });
  useSectionShortcuts(startNew, searchInput);
  // `?open=<id>` and `?new` are one-shot requests from another screen: take them, then clear them.
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) setSheetId(open);
  }
  if (create !== seenCreate) {
    setSeenCreate(create);
    if (create) setForm({ entityId: null });
  }
  useEffect(() => {
    if (open || create) {
      void navigate({
        to: '.',
        search: (prev) => ({ ...prev, open: undefined, new: undefined }),
        replace: true,
      });
    }
  }, [open, create, navigate]);
  const [tab, setTab] = useState(props.tabs?.items[0]?.id ?? '');
  const [moving, setMoving] = useState<EntitySummary | null>(null);

  const duplicate = useDuplicateEntity();
  const favorite = useSetFavorite();
  const move = useMoveEntity();
  const moveFolder = useMoveFolder();
  const trash = useTrashEntity();

  const needle = search.trim().toLowerCase();
  const searching = needle !== '';
  const inFolder = folderId ? subtreeIds(folders, folderId) : null;
  const inScope = searching
    ? entities.filter((e) => e.name.toLowerCase().includes(needle))
    : inFolder
      ? entities.filter((e) => e.folderId && inFolder.has(e.folderId))
      : entities;
  const { tabs } = props;
  const list = tabs ? inScope.filter((e) => inTab(tabs, e, tab)) : inScope;
  // The tab follows the open sheet, so a status change or a chain link never hides it.
  const sheetEntity = entities.find((e) => e.id === sheetId);
  if (tabs && sheetEntity && !inTab(tabs, sheetEntity, tab)) setTab(tabs.of(sheetEntity));
  const revealed = searching
    ? ancestorIds(
        folders,
        inScope.flatMap((e) => (e.folderId ? [e.folderId] : [])),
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
    duplicate: (e) => duplicate.mutate({ id: e.id, name: t`${e.name} (copy)` }),
    remove: async (e) => {
      setSheetId(null);
      await trash.mutateAsync(e.id).then(
        () => toast.info(t`"${e.name}" moved to the Trash.`),
        () => {},
      );
    },
    toggleFavorite: (e) => favorite.mutate({ id: e.id, favorite: !e.favorite }),
  };

  const api: SectionApi = {
    open: (id) => {
      setSearch('');
      setFolderId(null);
      setSheetId(id);
    },
    edit: (id) => {
      setSheetId(null);
      setForm({ entityId: id });
    },
    create: (onSave) => {
      setSheetId(null);
      setForm({ entityId: null, onSave });
    },
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: (event, args) =>
        isFolderDrag(args.context.active?.id ?? '')
          ? folderKeyboardCoordinates(event, args)
          : sortableKeyboardCoordinates(event, args),
    }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over) return;
    const id = String(active.id);
    const overId = String(over.id);
    if (isFolderDrag(id)) {
      const folderMove = folderMoveOnDrop(folders, id.slice('folder-drag:'.length), overId);
      if (folderMove) moveFolder.mutate(folderMove);
      return;
    }
    if (overId.startsWith('folder:')) {
      const target = overId.slice('folder:'.length);
      move.mutate({ id, folderId: target === 'root' ? null : target });
      return;
    }
    const placement = placementAfterDrop(list, id, overId);
    if (placement) move.mutate({ id, ...placement });
  }

  const nameOf = (id: string | number) => {
    const key = String(id);
    const folderName = (id: string) => (id === 'root' ? rootLabel : (paths.get(id) ?? id));
    if (key.startsWith('folder-drag:')) return folderName(key.slice('folder-drag:'.length));
    if (key.startsWith('folder-before:'))
      return t`before ${folderName(key.slice('folder-before:'.length))}`;
    if (key.startsWith('folder-after:'))
      return t`after ${folderName(key.slice('folder-after:'.length))}`;
    if (key.startsWith('folder:')) return folderName(key.slice('folder:'.length));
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
    <SectionApiContext value={api}>
      <section aria-labelledby="section-title" className="flex flex-col gap-4">
        <SectionToolbar
          title={title}
          Icon={Icon}
          color={color}
          total={entities.length}
          search={search}
          onSearch={setSearch}
          searchRef={searchInput}
          view={view}
          onView={setView}
          extraView={props.extraView}
          hasList={!!props.renderList}
          reorderable={reorderable}
          reorderBlocked={!searching && view === 'grid' && list.length > 1 && !reorderable}
        />
        {view === 'extra' && props.extraView ? (
          props.extraView.render()
        ) : (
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
            <div className="grid gap-4 md:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)]">
              <FolderTree
                scope={type}
                rootLabel={rootLabel}
                folders={folders}
                entities={entities}
                selectedId={folderId}
                onSelect={setFolderId}
                revealed={revealed}
                searching={searching}
              />
              <div aria-label={title} className="min-w-0 pb-24">
                {tabs && <SectionTabs tabs={tabs} counts={inScope} value={tab} onChange={setTab} />}
                {tabs && props.renderTabHeader?.(tab)}
                {list.length === 0 ? (
                  <p className="italic text-text-secondary">
                    {searching ? t`No ${title} match your search.` : emptyText}
                  </p>
                ) : view === 'list' && props.renderList ? (
                  props.renderList(list, actions, folderPath)
                ) : view === 'grid' ? (
                  <CardGrid
                    entities={list}
                    color={color}
                    renderMeta={(e) => props.renderCardMeta(e, folderPath(e))}
                    renderAction={props.renderCardAction}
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
        )}
        <button
          type="button"
          aria-label={t`New ${singular}`}
          title={t`New ${singular} (N)`}
          onClick={startNew}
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
            useTypeForm={props.useTypeForm}
            onSave={form.onSave}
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
        {props.extras}
      </section>
    </SectionApiContext>
  );
}
