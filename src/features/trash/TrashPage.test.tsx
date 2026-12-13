import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { folderBuilder, noteBuilder } from '../../test/builders';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');

const trashed = (overrides: Parameters<typeof noteBuilder>[0]) =>
  noteBuilder({ deletedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), ...overrides });

async function renderTrash(seed: Partial<FakeCore> = {}) {
  const core = installFakeCore(seed);
  const view = await renderWithProviders('/campaign/trash');
  await screen.findByRole('heading', { name: /^Trash/ });
  return { core, ...view };
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('trash page', () => {
  it('shows an empty state and disables Empty Trash', async () => {
    await renderTrash();

    expect(await screen.findByText('The Trash is empty.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Empty Trash' })).toBeDisabled();
  });

  it('lists deleted entries with type, folder and age', async () => {
    const folder = folderBuilder({ name: 'Rumours' });
    await renderTrash({
      folders: [folder],
      entities: [trashed({ name: 'Fish market', folderId: folder.id })],
    });

    const list = await screen.findByRole('list', { name: 'Deleted entries' });

    expect(within(list).getByText('Fish market')).toBeInTheDocument();
    expect(within(list).getByText('Notes / Rumours')).toBeInTheDocument();
    expect(within(list).getByText('Deleted 2 hours ago')).toBeInTheDocument();
  });

  it('filters by type', async () => {
    await renderTrash({
      entities: [trashed({ name: 'A note' }), trashed({ name: 'A rule', type: 'rule' })],
    });
    await screen.findByText('A note');

    fireEvent.click(screen.getByRole('button', { name: /^Rules/ }));

    expect(screen.queryByText('A note')).not.toBeInTheDocument();
    expect(screen.getByText('A rule')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    expect(screen.getByText('A note')).toBeInTheDocument();
  });

  it('restores an entry', async () => {
    const note = trashed({ name: 'Fish market' });
    await renderTrash({ entities: [note] });

    fireEvent.click(await screen.findByRole('button', { name: 'Restore Fish market' }));

    await waitFor(() => expect(commands.restoreEntity).toHaveBeenCalledWith(note.id));
    expect(await screen.findByText('The Trash is empty.')).toBeInTheDocument();
    expect(screen.getByText('"Fish market" restored.')).toBeInTheDocument();
  });

  it('asks before deleting one entry forever', async () => {
    const note = trashed({ name: 'Fish market' });
    await renderTrash({ entities: [note] });

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Fish market forever' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(commands.purgeEntity).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Fish market forever' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Delete forever',
      }),
    );

    await waitFor(() => expect(commands.purgeEntity).toHaveBeenCalledWith(note.id));
    expect(await screen.findByText('The Trash is empty.')).toBeInTheDocument();
  });

  it('asks before emptying the Trash', async () => {
    await renderTrash({ entities: [trashed({ name: 'One' }), trashed({ name: 'Two' })] });
    await screen.findByText('One');

    click('Empty Trash');
    const dialog = await screen.findByRole('alertdialog', { name: 'Empty the Trash?' });
    expect(
      within(dialog).getByText("2 entries will be deleted for good. This can't be undone."),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(commands.emptyTrash).not.toHaveBeenCalled();

    click('Empty Trash');
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Empty Trash' }),
    );

    await waitFor(() => expect(commands.emptyTrash).toHaveBeenCalled());
    expect(await screen.findByText('The Trash is empty.')).toBeInTheDocument();
  });

  it('is reached from the footer link, with the count', async () => {
    await renderTrash({ entities: [trashed({ name: 'One' })] });
    const link = await screen.findByRole('link', { name: /Trash \(1\)/ });

    expect(link).toHaveAttribute('href', '/campaign/trash');
  });
});
