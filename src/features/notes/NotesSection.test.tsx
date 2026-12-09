import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { folderBuilder, noteBuilder } from '../../test/builders';
import { descriptionEditor, pasteText } from '../../test/editor';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: () => Promise.resolve('/docs'),
  join: (...parts: string[]) => Promise.resolve(parts.join('/')),
}));

async function renderNotes(seed: Partial<FakeCore> = {}) {
  const core = installFakeCore(seed);
  const view = await renderWithProviders('/campaign/notes');
  await screen.findByRole('heading', { name: 'Notes' });
  return { core, ...view };
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const NAME = /^Name/;
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('notes: create, edit, duplicate, favorite', () => {
  it('creates a note that then appears in the grid', async () => {
    await renderNotes();

    click('New note');
    type(NAME, 'Smuggler tunnels');
    pasteText(descriptionEditor(), 'Under the docks.\n\nEntrance behind the net loft.');
    click('Save');

    expect(await screen.findByRole('button', { name: 'Smuggler tunnels' })).toBeInTheDocument();
    expect(commands.createEntity).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'note',
        name: 'Smuggler tunnels',
        folderId: null,
        data: { type: 'note' },
        body: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Under the docks.' }] },
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Entrance behind the net loft.' }],
            },
          ],
        },
      }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps Save disabled until the note has a name', async () => {
    await renderNotes();

    click('New note');

    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('edits a note name and description from the card', async () => {
    const note = noteBuilder({ name: 'Old name' });
    await renderNotes({ entities: [note] });

    click('Edit Old name');
    await screen.findByLabelText(NAME);
    type(NAME, 'New name');
    click('Save');

    expect(await screen.findByRole('button', { name: 'New name' })).toBeInTheDocument();
    expect(commands.updateEntity).toHaveBeenCalledWith(
      note.id,
      expect.objectContaining({ name: 'New name' }),
    );
  });

  it('duplicates a note', async () => {
    await renderNotes({ entities: [noteBuilder({ name: 'Rumours' })] });

    click('Duplicate Rumours');

    expect(await screen.findByRole('button', { name: 'Rumours (copy)' })).toBeInTheDocument();
  });

  it('toggles favorite from the card star', async () => {
    const note = noteBuilder({ name: 'Rumours' });
    await renderNotes({ entities: [note] });

    click('Favorite Rumours');

    expect(await screen.findByRole('button', { name: 'Unfavorite Rumours' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(commands.setFavorite).toHaveBeenCalledWith(note.id, true);
  });

  it('saves the favorite switch of a new note with the note itself', async () => {
    await renderNotes();

    click('New note');
    type(NAME, 'Starred');
    fireEvent.click(screen.getByRole('switch', { name: 'Favorite' }));
    click('Save');

    await waitFor(() =>
      expect(commands.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({ favorite: true }),
      ),
    );
  });
});

describe('notes: form', () => {
  it('asks before discarding unsaved changes', async () => {
    await renderNotes();
    click('New note');
    type(NAME, 'Half written');

    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    click('Cancel');
    const confirm = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByLabelText(NAME)).toHaveValue('Half written');

    click('Cancel');
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard' }),
    );

    await waitFor(() => expect(screen.queryByLabelText(NAME)).not.toBeInTheDocument());
    expect(commands.createEntity).not.toHaveBeenCalled();
  });

  it('closes an untouched form without asking', async () => {
    await renderNotes();
    click('New note');

    click('Cancel');

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText(NAME)).not.toBeInTheDocument());
  });

  it('preselects the folder that is open when creating', async () => {
    const folder = folderBuilder({ name: 'Rumours' });
    await renderNotes({ folders: [folder] });

    fireEvent.click(screen.getByRole('treeitem', { name: /Rumours/ }));
    click('New note');

    expect(screen.getByLabelText('Folder')).toHaveTextContent('Rumours');
  });
});

describe('notes: move and trash', () => {
  it('moves a note to a folder through the Move dialog', async () => {
    const folder = folderBuilder({ name: 'Harbor' });
    const note = noteBuilder({ name: 'Rumours' });
    await renderNotes({ entities: [note], folders: [folder] });

    click('Move Rumours');
    const dialog = await screen.findByRole('dialog', { name: 'Move to folder' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Harbor' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));

    await waitFor(() =>
      expect(commands.moveEntity).toHaveBeenCalledWith(note.id, folder.id, null, null),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('creates a folder from the Move dialog and selects it', async () => {
    await renderNotes({ entities: [noteBuilder({ name: 'Rumours' })] });

    click('Move Rumours');
    const dialog = await screen.findByRole('dialog', { name: 'Move to folder' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'New folder' }));
    fireEvent.change(await screen.findByLabelText('Folder name'), { target: { value: 'Lore' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect(await within(dialog).findByRole('radio', { name: 'Lore' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('moves a deleted note to the Trash with a message', async () => {
    await renderNotes({ entities: [noteBuilder({ name: 'Rumours' })] });

    click('Delete Rumours');

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Rumours' })).not.toBeInTheDocument(),
    );
    expect(await screen.findByText('"Rumours" moved to the Trash.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Trash \(1\)/ })).toBeInTheDocument();
  });
});

describe('notes: folders', () => {
  it('creates, renames and deletes a folder', async () => {
    await renderNotes();

    click('New folder');
    fireEvent.change(await screen.findByLabelText('Folder name'), { target: { value: 'Lore' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(await screen.findByRole('treeitem', { name: /Lore/ })).toBeInTheDocument();

    click('Rename folder Lore');
    fireEvent.change(await screen.findByLabelText('Folder name'), { target: { value: 'History' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    expect(await screen.findByRole('treeitem', { name: /History/ })).toBeInTheDocument();

    click('Delete folder History');
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete folder' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('treeitem', { name: /History/ })).not.toBeInTheDocument(),
    );
  });

  it('creates a subfolder inside the selected folder', async () => {
    const parent = folderBuilder({ name: 'Lore' });
    await renderNotes({ folders: [parent] });

    fireEvent.click(screen.getByRole('treeitem', { name: /Lore/ }));
    click('New folder');
    fireEvent.change(await screen.findByLabelText('Folder name'), { target: { value: 'Myths' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect(await screen.findByRole('treeitem', { name: /Myths/ })).toBeInTheDocument();
    expect(commands.createFolder).toHaveBeenCalledWith('note', 'Myths', parent.id);
  });

  it('explains why a folder that still holds notes cannot be deleted', async () => {
    const folder = folderBuilder({ name: 'Lore' });
    await renderNotes({ folders: [folder], entities: [noteBuilder({ folderId: folder.id })] });

    click('Delete folder Lore');
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete folder' }),
    );

    expect(await screen.findByText(/still holds entries or subfolders/)).toBeInTheDocument();
    expect(screen.getByRole('treeitem', { name: /Lore/ })).toBeInTheDocument();
  });

  it('shows only the notes of the selected folder and its subfolders', async () => {
    const lore = folderBuilder({ name: 'Lore' });
    const myths = folderBuilder({ name: 'Myths', parentId: lore.id });
    await renderNotes({
      folders: [lore, myths],
      entities: [
        noteBuilder({ name: 'Root note' }),
        noteBuilder({ name: 'Lore note', folderId: lore.id }),
        noteBuilder({ name: 'Myth note', folderId: myths.id }),
      ],
    });

    fireEvent.click(screen.getByRole('treeitem', { name: /Lore/ }));

    expect(screen.queryByRole('button', { name: 'Root note' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lore note' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Myth note' })).toBeInTheDocument();
  });

  it('expands collapsed folders that hold search matches', async () => {
    const lore = folderBuilder({ name: 'Lore' });
    const myths = folderBuilder({ name: 'Myths', parentId: lore.id });
    await renderNotes({
      folders: [lore, myths],
      entities: [
        noteBuilder({ name: 'Tide myth', folderId: myths.id }),
        noteBuilder({ name: 'Other' }),
      ],
    });
    expect(screen.queryByRole('treeitem', { name: /Myths/ })).not.toBeInTheDocument();

    type('Search Notes', 'tide');

    expect(await screen.findByRole('treeitem', { name: /Myths/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tide myth' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Other' })).not.toBeInTheDocument();
  });

  it('says so when a search matches nothing', async () => {
    await renderNotes({ entities: [noteBuilder({ name: 'Rumours' })] });

    type('Search Notes', 'zzz');

    expect(screen.getByText('No Notes match your search.')).toBeInTheDocument();
  });
});

describe('notes: sheet', () => {
  const notes = () => [
    noteBuilder({
      name: 'First',
      body: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Body of first' }] }],
      },
    }),
    noteBuilder({ name: 'Second' }),
    noteBuilder({ name: 'Third' }),
  ];

  it('shows the note with its description and a counter', async () => {
    await renderNotes({ entities: notes() });

    click('First');

    const sheet = await screen.findByRole('dialog', { name: 'First' });
    expect(await within(sheet).findByText('Body of first')).toBeInTheDocument();
    expect(within(sheet).getByText('1 of 3')).toBeInTheDocument();
  });

  it('walks the list with the arrow buttons and the arrow keys', async () => {
    await renderNotes({ entities: notes() });
    click('First');
    await screen.findByRole('dialog', { name: 'First' });
    expect(screen.getByRole('button', { name: 'Previous note' })).toBeDisabled();

    click('Next note');
    expect(await screen.findByRole('dialog', { name: 'Second' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
    expect(await screen.findByRole('dialog', { name: 'Third' })).toBeInTheDocument();
    expect(screen.getByText('3 of 3')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
    expect(screen.getByRole('dialog', { name: 'Third' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' });
    expect(await screen.findByRole('dialog', { name: 'Second' })).toBeInTheDocument();
  });

  it('closes with Escape', async () => {
    await renderNotes({ entities: notes() });
    click('First');
    const sheet = await screen.findByRole('dialog', { name: 'First' });

    fireEvent.keyDown(sheet, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('edits, duplicates and deletes from the footer', async () => {
    await renderNotes({ entities: notes() });
    click('Second');
    const sheet = await screen.findByRole('dialog', { name: 'Second' });

    fireEvent.click(within(sheet).getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(commands.duplicateEntity).toHaveBeenCalled());

    fireEvent.click(within(sheet).getByRole('button', { name: 'Edit' }));
    expect(await screen.findByLabelText(NAME)).toHaveValue('Second');
  });

  it('deletes from the footer and closes the sheet', async () => {
    await renderNotes({ entities: notes() });
    click('Second');
    const sheet = await screen.findByRole('dialog', { name: 'Second' });

    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(commands.trashEntity).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('notes: table view', () => {
  it('switches to a table with the folder column and back', async () => {
    const folder = folderBuilder({ name: 'Lore' });
    await renderNotes({
      folders: [folder],
      entities: [
        noteBuilder({ name: 'Rumours', folderId: folder.id }),
        noteBuilder({ name: 'Loose' }),
      ],
    });

    click('Table view');
    const table = screen.getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Folder' })).toBeInTheDocument();
    const row = within(table).getByRole('row', { name: /Rumours/ });
    expect(within(row).getByText('Lore')).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Favorite Rumours' }));
    await waitFor(() => expect(commands.setFavorite).toHaveBeenCalled());

    click('Grid view');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });
});

describe('notes: updated time and order hint', () => {
  const twoHoursAgo = () => new Date(Date.now() - 2 * 3_600_000).toISOString();

  it('shows when a note was last updated on the card and in the table', async () => {
    await renderNotes({ entities: [noteBuilder({ name: 'Rumours', updatedAt: twoHoursAgo() })] });

    expect(screen.getByText('Updated 2 hours ago')).toBeInTheDocument();
    click('Table view');
    expect(screen.getByRole('columnheader', { name: 'Updated' })).toBeInTheDocument();
    expect(screen.getByText('2 hours ago')).toBeInTheDocument();
  });

  it('explains why manual order is off when folders are mixed', async () => {
    const folder = folderBuilder({ name: 'Lore' });
    await renderNotes({
      folders: [folder],
      entities: [noteBuilder({ name: 'A' }), noteBuilder({ name: 'B', folderId: folder.id })],
    });

    expect(screen.getByText('Open a single folder to reorder by hand.')).toBeInTheDocument();
  });
});

describe('notes: empty state', () => {
  it('shows the empty message', async () => {
    await renderNotes();

    expect(screen.getByText('No notes yet.')).toBeInTheDocument();
  });
});
