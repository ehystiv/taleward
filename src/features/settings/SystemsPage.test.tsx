import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { open, save } from '@tauri-apps/plugin-dialog';
import { commands, type AppError, type SwitchPreview } from '../../bindings';
import { brokenBuilder, summaryOfSystem, systemBuilder } from '../../test/builders';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';
import { toast } from '../../components/toast-store';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/webview', () => ({ getCurrentWebview: vi.fn() }));

type DragHandler = (event: {
  payload: { type: 'enter' | 'over' | 'drop' | 'leave'; paths?: string[] };
}) => void;
let dragHandler: DragHandler;
let unlisten: ReturnType<typeof vi.fn>;

beforeEach(() => {
  unlisten = vi.fn();
  vi.mocked(getCurrentWebview).mockReturnValue({
    onDragDropEvent: (handler: DragHandler) => {
      dragHandler = handler;
      return Promise.resolve(unlisten);
    },
  } as unknown as ReturnType<typeof getCurrentWebview>);
});

const imported = systemBuilder();
const dnd = systemBuilder({ id: 'dnd5e', name: 'D&D 5e', version: '1.0.0', author: 'Taleward' });

async function renderSystems(seed: Partial<FakeCore> = {}) {
  const core = installFakeCore({ library: [imported], ...seed });
  const view = await renderWithProviders('/campaign/settings/systems');
  await screen.findByRole('heading', { name: 'Game systems' });
  await waitFor(() => expect(maybeRow(imported.name)).toBeDefined());
  return { core, ...view };
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const maybeRow = (name: string) =>
  screen
    .queryAllByRole('listitem')
    .find((li) => li.textContent?.startsWith(name) && li.querySelector('button'));
const rowOf = (name: string) => maybeRow(name)!;

describe('available systems', () => {
  it('lists systems with their origin chips and metadata', async () => {
    await renderSystems();

    const row = within(rowOf(imported.name));

    expect(within(rowOf('Generic')).getByText('Built-in')).toBeInTheDocument();
    expect(within(rowOf(imported.name)).getByText('Imported')).toBeInTheDocument();
    expect(row.getByText('0.3.1')).toBeInTheDocument();
    expect(row.getByText('by lantern_crew')).toBeInTheDocument();
    expect(row.getByText('CC-BY-SA-4.0')).toBeInTheDocument();
    expect(within(rowOf('Generic')).getByText('In use')).toBeInTheDocument();
  });

  it('offers Edit and Remove for library systems only', async () => {
    await renderSystems();

    expect(within(rowOf('Generic')).queryByText('Edit')).not.toBeInTheDocument();
    expect(within(rowOf('Generic')).queryByText('Remove')).not.toBeInTheDocument();
    expect(within(rowOf(imported.name)).getByRole('link', { name: /Edit/ })).toBeInTheDocument();
    expect(
      within(rowOf(imported.name)).getByRole('button', { name: /Remove/ }),
    ).toBeInTheDocument();
  });

  it('shows broken library files with their reason', async () => {
    await renderSystems({ broken: [brokenBuilder()] });

    const block = await screen.findByRole('region', { name: 'Files that could not be loaded' });

    expect(block).toHaveTextContent('old.taleward-system.json');
    expect(block).toHaveTextContent('Not valid JSON.');
  });

  it('exports to the chosen path and ignores a cancelled dialog', async () => {
    await renderSystems();
    vi.mocked(save).mockResolvedValueOnce(null).mockResolvedValueOnce('/out/seventh.json');
    vi.mocked(commands.exportSystem).mockResolvedValue(null);
    const exportButton = within(rowOf(imported.name)).getByRole('button', { name: /Export/ });

    fireEvent.click(exportButton);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(commands.exportSystem).not.toHaveBeenCalled();
    fireEvent.click(exportButton);

    await waitFor(() =>
      expect(commands.exportSystem).toHaveBeenCalledWith('seventh-tide', '/out/seventh.json'),
    );
    expect(save).toHaveBeenLastCalledWith({
      defaultPath: 'seventh-tide.taleward-system.json',
      filters: [{ name: 'Game system', extensions: ['json'] }],
    });
  });

  it('asks for confirmation before removing a library system', async () => {
    const { core } = await renderSystems();

    fireEvent.click(within(rowOf(imported.name)).getByRole('button', { name: /Remove/ }));
    const dialog = await screen.findByRole('alertdialog');

    expect(dialog).toHaveTextContent('Campaigns that use it keep their own copy.');
    expect(commands.removeSystem).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(commands.removeSystem).toHaveBeenCalledWith('seventh-tide'));
    await waitFor(() => expect(maybeRow(imported.name)).toBeUndefined());
    expect(core.library).toEqual([]);
  });
});

describe('duplicate dialog', () => {
  async function openDuplicate() {
    await renderSystems();
    fireEvent.click(within(rowOf('Generic')).getByRole('button', { name: /Duplicate/ }));
    return screen.findByRole('dialog', { name: 'Duplicate Generic' });
  }

  it.each(['has space', 'café', 'a/b', ''])('rejects the id "%s"', async (id) => {
    const dialog = await openDuplicate();

    fireEvent.change(within(dialog).getByLabelText('Id'), { target: { value: id } });

    expect(within(dialog).getByRole('button', { name: 'Duplicate' })).toBeDisabled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Use only letters, digits');
  });

  it('derives the id from the name until the id is edited', async () => {
    const dialog = await openDuplicate();
    const id = within(dialog).getByLabelText('Id');

    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Mon Système 2' } });
    expect(id).toHaveValue('mon-systeme-2');

    fireEvent.change(id, { target: { value: 'custom' } });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Other' } });
    expect(id).toHaveValue('custom');
  });

  it('creates the copy with the new id and name', async () => {
    const dialog = await openDuplicate();

    fireEvent.change(within(dialog).getByLabelText('Id'), { target: { value: 'my_generic-2' } });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'My Generic' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duplicate' }));

    await waitFor(() =>
      expect(commands.duplicateSystem).toHaveBeenCalledWith(
        'generic',
        'my_generic-2',
        'My Generic',
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(maybeRow('My Generic')).toBeDefined());
  });

  it('shows the core error inline', async () => {
    const dialog = await openDuplicate();
    vi.mocked(commands.duplicateSystem).mockRejectedValue({
      kind: 'InvalidInput',
      detail: 'id taken',
    } satisfies AppError);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Duplicate' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('id taken');
  });
});

describe('import', () => {
  const result = (replaced: boolean) => ({
    system: summaryOfSystem(imported),
    replaced,
  });

  it.each([
    [false, 'Imported Seventh Tide 2e 0.3.1'],
    [true, 'Updated Seventh Tide 2e 0.3.1'],
  ])('imports a picked file (replaced: %s) and says so', async (replaced, message) => {
    await renderSystems();
    const spy = vi.spyOn(toast, 'info');
    vi.mocked(open).mockResolvedValue('/in/system.json');
    vi.mocked(commands.importSystem).mockResolvedValue(result(replaced));

    click('Import a system file…');

    await waitFor(() => expect(commands.importSystem).toHaveBeenCalledWith('/in/system.json'));
    await waitFor(() => expect(spy).toHaveBeenCalledWith(message));
    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ filters: [{ name: 'Game system', extensions: ['json'] }] }),
    );
  });

  it('does nothing when the dialog is cancelled', async () => {
    await renderSystems();
    vi.mocked(open).mockResolvedValue(null);

    click('Import a system file…');

    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(commands.importSystem).not.toHaveBeenCalled();
  });

  it('shows an InvalidSystem error inline', async () => {
    await renderSystems();
    vi.mocked(open).mockResolvedValue('/in/bad.json');
    vi.mocked(commands.importSystem).mockRejectedValue({
      kind: 'InvalidSystem',
      detail: 'format version 2',
    } satisfies AppError);

    click('Import a system file…');

    expect(await screen.findByRole('alert')).toHaveTextContent('format version 2');
  });

  it('imports a file dropped on the window and stops listening on leave', async () => {
    const { unmount } = await renderSystems();
    vi.mocked(commands.importSystem).mockResolvedValue(result(false));

    dragHandler({ payload: { type: 'drop', paths: ['/in/dropped.json'] } });

    await waitFor(() => expect(commands.importSystem).toHaveBeenCalledWith('/in/dropped.json'));
    unmount();
    expect(unlisten).toHaveBeenCalled();
  });

  it('opens the browse dialog from the drop zone with Enter', async () => {
    await renderSystems();
    vi.mocked(open).mockResolvedValue(null);

    fireEvent.keyDown(screen.getByRole('button', { name: /Drop a .taleward-system.json/ }), {
      key: 'Enter',
    });

    await waitFor(() => expect(open).toHaveBeenCalled());
  });
});

describe('campaign system', () => {
  it('shows how many conditions the campaign system has', async () => {
    const conditions = [{ key: 'stunned', label: 'Stunned', color: 'rose' as const }];

    await renderSystems({ system: systemBuilder({ conditions }) });

    expect(await screen.findByText('1 conditions')).toBeInTheDocument();
  });
});

describe('switch system', () => {
  const preview: SwitchPreview = {
    kept: [{ key: 'hp', label: 'HP max' }],
    moved: [{ key: 'ac', label: 'AC' }],
    added: [{ key: 'panache', label: 'Panache' }],
  };

  it('previews kept, moved and added fields, then switches and refreshes', async () => {
    const { core } = await renderSystems();
    vi.mocked(commands.previewSystemSwitch).mockResolvedValue(preview);
    vi.mocked(commands.switchCampaignSystem).mockImplementation(async (id) => {
      core.system = core.library.find((s) => s.id === id)!;
      return (await commands.getCampaign())!;
    });

    click('Switch system…');
    fireEvent.click(await screen.findByRole('radio', { name: /Seventh Tide 2e/ }));

    expect(await screen.findByText('Fields kept')).toBeInTheDocument();
    expect(screen.getByText('Moved to Other fields')).toBeInTheDocument();
    expect(screen.getByText('Added, empty until filled')).toBeInTheDocument();
    for (const label of ['HP max', 'AC', 'Panache'])
      expect(screen.getByText(label)).toBeInTheDocument();
    expect(
      screen.getByText(
        "Nothing is deleted: values for fields the new system doesn't have stay on each NPC under Other fields.",
      ),
    ).toBeInTheDocument();
    expect(commands.previewSystemSwitch).toHaveBeenCalledWith('seventh-tide');
    vi.mocked(commands.getCampaignSystem).mockClear();
    click('Switch to Seventh Tide 2e');

    await waitFor(() => expect(commands.switchCampaignSystem).toHaveBeenCalledWith('seventh-tide'));
    await waitFor(() => expect(commands.getCampaignSystem).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('Fields kept')).not.toBeInTheDocument());
    expect(within(rowOf(imported.name)).getByText('In use')).toBeInTheDocument();
  });

  it('keeps Switch disabled until a system is chosen and closes on Cancel', async () => {
    await renderSystems({ builtIn: [dnd] });

    click('Switch system…');

    expect(screen.getByRole('button', { name: 'Switch' })).toBeDisabled();
    click('Cancel');
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
});
