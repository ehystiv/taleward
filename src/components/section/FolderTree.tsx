import { useDndMonitor, useDraggable, useDroppable } from '@dnd-kit/core';
import { useLingui } from '@lingui/react/macro';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Pencil,
  Trash2,
} from 'lucide-react';
import { Fragment, useState } from 'react';
import type { Folder as FolderModel } from '../../features/entities/types';
import { useCreateFolder, useDeleteFolder, useRenameFolder } from '../../features/entities/folders';
import {
  flattenFolders,
  folderDragId,
  folderDrop,
  subtreeIds,
  type FolderNode,
} from '../../features/entities/folderTree';
import { ConfirmDialog } from '../ConfirmDialog';
import { ghostButton, iconButton } from '../styles';
import { FolderNameDialog } from './FolderNameDialog';

interface FolderTreeProps {
  scope: string;
  rootLabel: string;
  folders: FolderModel[];
  /** Only the folder of each entry is read, so maps fit as well as entities. */
  entities: { folderId: string | null }[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Folders that must be open, e.g. because they hold search matches. */
  revealed: Set<string>;
  /** A search is active, so no folder is the current scope. */
  searching?: boolean;
}

type Prompt = { kind: 'create' } | { kind: 'rename'; folder: FolderModel };

export function FolderTree({
  scope,
  rootLabel,
  folders,
  entities,
  selectedId,
  onSelect,
  revealed,
  searching = false,
}: FolderTreeProps) {
  const { t } = useLingui();
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [deleting, setDeleting] = useState<FolderModel | null>(null);
  const [draggingFolder, setDraggingFolder] = useState(false);
  useDndMonitor({
    onDragStart: ({ active }) => setDraggingFolder(String(active.id).startsWith('folder-drag:')),
    onDragEnd: () => setDraggingFolder(false),
    onDragCancel: () => setDraggingFolder(false),
  });
  const createFolder = useCreateFolder();
  const renameFolder = useRenameFolder();
  const deleteFolder = useDeleteFolder();

  const nodes = flattenFolders(folders);
  const hasChildren = (id: string) => folders.some((f) => f.parentId === id);
  const isOpen = (id: string) => opened.has(id) || revealed.has(id);
  const countIn = (id: string) => {
    const ids = subtreeIds(folders, id);
    return entities.filter((e) => e.folderId && ids.has(e.folderId)).length;
  };
  // A row is visible when every ancestor is open.
  const byId = new Map(folders.map((f) => [f.id, f]));
  const visible = nodes.filter(({ folder }) => {
    for (let p = folder.parentId; p; p = byId.get(p)?.parentId ?? null) {
      if (!isOpen(p)) return false;
    }
    return true;
  });

  const toggle = (id: string) =>
    setOpened((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  async function submitPrompt(name: string) {
    const current = prompt;
    setPrompt(null);
    if (current?.kind === 'rename') {
      await renameFolder.mutateAsync({ id: current.folder.id, name }).catch(() => {});
    } else if (current) {
      const parentId = selectedId;
      const created = await createFolder.mutateAsync({ scope, name, parentId }).catch(() => null);
      if (created && parentId) setOpened((prev) => new Set(prev).add(parentId));
    }
  }

  async function confirmDelete() {
    const folder = deleting;
    setDeleting(null);
    if (!folder) return;
    const deleted = await deleteFolder.mutateAsync(folder.id).then(
      () => true,
      () => false,
    );
    if (deleted && selectedId === folder.id) onSelect(folder.parentId);
  }

  return (
    <aside
      aria-label={t`Folders`}
      className="flex flex-col gap-3 rounded-md border border-border-faint bg-surface p-3"
    >
      <span className="font-display text-xs tracking-[0.08em] text-text-muted [font-variant:small-caps]">
        {t`Folders`}
      </span>
      <ul role="tree" aria-label={t`Folders`} className="flex flex-col gap-0.5">
        <TreeRow
          dropId={folderDrop.onto(null)}
          depth={0}
          name={rootLabel}
          count={entities.length}
          selected={!searching && selectedId === null}
          onSelect={() => onSelect(null)}
          Icon={FolderOpen}
        />
        {visible.map((node, i) => (
          <Fragment key={node.folder.id}>
            {draggingFolder && (
              <DropGap id={folderDrop.before(node.folder.id)} depth={node.depth + 1} />
            )}
            <FolderRow
              node={node}
              selected={!searching && selectedId === node.folder.id}
              expandable={hasChildren(node.folder.id)}
              open={isOpen(node.folder.id)}
              count={countIn(node.folder.id)}
              onSelect={() => onSelect(node.folder.id)}
              onToggle={() => toggle(node.folder.id)}
              onRename={() => setPrompt({ kind: 'rename', folder: node.folder })}
              onDelete={() => setDeleting(node.folder)}
            />
            {draggingFolder && i === visible.length - 1 && (
              <DropGap id={folderDrop.after(node.folder.id)} depth={node.depth + 1} />
            )}
          </Fragment>
        ))}
      </ul>
      <button
        type="button"
        className={`${ghostButton} justify-center`}
        onClick={() => setPrompt({ kind: 'create' })}
      >
        <FolderPlus aria-hidden="true" size={16} />
        {t`New folder`}
      </button>
      {prompt && (
        <FolderNameDialog
          title={prompt.kind === 'create' ? t`New folder` : t`Rename folder`}
          confirmLabel={prompt.kind === 'create' ? t`Create` : t`Rename`}
          initialName={prompt.kind === 'rename' ? prompt.folder.name : ''}
          onSubmit={(name) => void submitPrompt(name)}
          onClose={() => setPrompt(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t`Delete folder?`}
          description={t`The folder "${deleting.name}" will be deleted. Folders that still hold entries cannot be deleted.`}
          confirmLabel={t`Delete folder`}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        />
      )}
    </aside>
  );
}

interface TreeRowProps {
  dropId: string;
  depth: number;
  name: string;
  count: number;
  selected: boolean;
  onSelect: () => void;
  Icon: typeof Folder;
  chevron?: { open: boolean; onToggle: () => void } | null;
  actions?: React.ReactNode;
  ariaExpanded?: boolean;
  /** Makes the row draggable, with a grip to start the drag. */
  dragId?: string;
}

function TreeRow({
  dropId,
  depth,
  name,
  count,
  selected,
  onSelect,
  Icon,
  chevron,
  actions,
  ariaExpanded,
  dragId,
}: TreeRowProps) {
  const { t } = useLingui();
  const { setNodeRef, isOver } = useDroppable({ id: dropId });
  const {
    setNodeRef: setDragNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
  } = useDraggable({
    id: dragId ?? dropId,
    disabled: !dragId,
  });
  return (
    <li role="none" ref={setNodeRef}>
      <div
        ref={setDragNodeRef}
        className={`group flex items-center rounded-sm border-l-2 pr-1 ${
          selected ? 'border-gold bg-active-bg text-gold-light' : 'border-transparent'
        } ${isOver ? 'outline outline-2 outline-gold' : ''}`}
        style={{ paddingLeft: depth * 14 }}
      >
        {dragId && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={t`Move folder ${name}`}
            className="cursor-grab touch-none p-1 text-text-muted hover:text-gold-light"
          >
            <GripVertical aria-hidden="true" size={14} />
          </button>
        )}
        {chevron ? (
          <button
            type="button"
            className={iconButton}
            aria-label={chevron.open ? t`Collapse ${name}` : t`Expand ${name}`}
            onClick={chevron.onToggle}
          >
            {chevron.open ? (
              <ChevronDown aria-hidden="true" size={14} />
            ) : (
              <ChevronRight aria-hidden="true" size={14} />
            )}
          </button>
        ) : (
          <span className="inline-block size-8" aria-hidden="true" />
        )}
        <button
          type="button"
          role="treeitem"
          aria-selected={selected}
          aria-level={depth + 1}
          aria-expanded={ariaExpanded}
          onClick={onSelect}
          className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left hover:text-gold-light"
        >
          <Icon aria-hidden="true" size={16} className="shrink-0" />
          <span className="truncate">{name}</span>
          <span className="ml-auto font-num text-xs text-text-muted">{count}</span>
        </button>
        <span className="flex opacity-60 focus-within:opacity-100 group-hover:opacity-100">
          {actions}
        </span>
      </div>
    </li>
  );
}

interface FolderRowProps {
  node: FolderNode;
  selected: boolean;
  expandable: boolean;
  open: boolean;
  count: number;
  onSelect: () => void;
  onToggle: () => void;
  onRename: () => void;
  onDelete: () => void;
}

function FolderRow({
  node,
  selected,
  expandable,
  open,
  count,
  onSelect,
  onToggle,
  onRename,
  onDelete,
}: FolderRowProps) {
  const { t } = useLingui();
  const { folder, depth } = node;
  return (
    <TreeRow
      dropId={folderDrop.onto(folder.id)}
      dragId={folderDragId(folder.id)}
      depth={depth + 1}
      name={folder.name}
      count={count}
      selected={selected}
      onSelect={onSelect}
      Icon={open && expandable ? FolderOpen : Folder}
      chevron={expandable ? { open, onToggle } : null}
      ariaExpanded={expandable ? open : undefined}
      actions={
        <>
          <button
            type="button"
            className={iconButton}
            aria-label={t`Rename folder ${folder.name}`}
            onClick={onRename}
          >
            <Pencil aria-hidden="true" size={14} />
          </button>
          <button
            type="button"
            className={iconButton}
            aria-label={t`Delete folder ${folder.name}`}
            title={count > 0 ? t`Empty the folder first` : undefined}
            disabled={count > 0}
            onClick={onDelete}
          >
            <Trash2 aria-hidden="true" size={14} />
          </button>
        </>
      }
    />
  );
}

/** Thin drop zone between two folder rows, shown only while a folder is dragged. */
function DropGap({ id, depth }: { id: string; depth: number }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <li
      role="none"
      ref={setNodeRef}
      aria-hidden="true"
      style={{ marginLeft: depth * 14 }}
      className={`h-2 rounded-sm ${isOver ? 'bg-gold' : 'bg-border-subtle/40'}`}
    />
  );
}
