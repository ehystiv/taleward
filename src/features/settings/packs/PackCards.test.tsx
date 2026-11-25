import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { open, save } from '@tauri-apps/plugin-dialog';
import {
  commands,
  type PackExportPreview,
  type PackImportResult,
  type PackPreview_Serialize,
} from '../../../bindings';
import { toast } from '../../../components/toast-store';
import { folderBuilder, noteBuilder } from '../../../test/builders';
import { installFakeCore } from '../../../test/fakeCore';
import { mapSummaryBuilder } from '../../../test/mapBuilders';
import { renderWithQuery } from '../../../test/renderWithQuery';
import { PackCards } from './PackCards';

vi.mock('../../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
const autosaves = vi.hoisted(() => ({ settled: true }));
vi.mock('../../entities/autosave', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../entities/autosave')>()),
  watchAutosaves: () => () => Promise.resolve(autosaves.settled),
}));

beforeEach(() => {
  autosaves.settled = true;
});

const quests = [
  noteBuilder({ id: 'q1', type: 'quest', name: 'Tide Below' }),
  noteBuilder({ id: 'q2', type: 'quest', name: 'Oil', folderId: 'act' }),
  noteBuilder({ id: 'q3', type: 'quest', name: 'Salt', folderId: 'act' }),
];
const preview: PackExportPreview = {
  entities: 3,
  maps: 1,
  images: 2,
  addedPlaces: 1,
  plainMentions: 2,
};

function setup() {
  installFakeCore({
    entities: quests,
    folders: [folderBuilder({ id: 'act', scope: 'quest', name: 'Act 1' })],
  });
  vi.mocked(commands.listMaps).mockResolvedValue([mapSummaryBuilder({ name: 'Cellar' })]);
  vi.mocked(commands.previewPackExport).mockResolvedValue(preview);
  vi.mocked(commands.exportPack).mockResolvedValue(null);
  return renderWithQuery(<PackCards />);
}

const button = (name: string) => screen.getByRole('button', { name });
const box = (name: string) => screen.getByRole('checkbox', { name });
const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });

async function openExport(loaded = '0 of 3') {
  fireEvent.click(button('Choose what to export…'));
  const dialog = await screen.findByRole('dialog', { name: 'Export a content pack' });
  // The sections load after the dialog opens.
  await screen.findByText(loaded);
  return dialog;
}

describe('export dialog', () => {
  it('starts with nothing picked and Export disabled', async () => {
    setup();
    await openExport();

    expect(button('Export…')).toBeDisabled();
    expect(box('Quests')).not.toBeChecked();
  });

  it('shows a section as partly ticked when only some of it is', async () => {
    setup();
    await openExport();

    fireEvent.click(button('Show Quests'));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Tide Below' }));

    expect(box('Quests')).toBePartiallyChecked();
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    expect(box('Act 1')).not.toBeChecked();
  });

  it('ticks a folder with everything inside it', async () => {
    setup();
    await openExport();
    fireEvent.click(button('Show Quests'));

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Act 1' }));

    expect(box('Oil')).toBeChecked();
    expect(box('Salt')).toBeChecked();
    expect(box('Tide Below')).not.toBeChecked();
    expect(box('Quests')).toBePartiallyChecked();
  });

  it('shows the preview line and the notes about what is added', async () => {
    setup();
    await openExport();

    fireEvent.click(box('Quests'));

    expect(await screen.findByText(/3 entries/)).toHaveTextContent('3 entries · 1 map · 2 images');
    expect(screen.getByText(/Also added: 1 place/)).toBeInTheDocument();
    expect(screen.getByText(/2 mentions of entries left out/)).toBeInTheDocument();
  });

  it('asks for the entries and maps that are ticked, and saves where the GM picks', async () => {
    setup();
    vi.mocked(save).mockResolvedValue('/out/pack.zip');
    const spy = vi.spyOn(toast, 'info');
    await openExport();
    type('Name', 'The Gullet');
    type('Author', 'Mara');
    fireEvent.click(box('Quests'));
    fireEvent.click(box('Maps'));

    await waitFor(() => expect(button('Export…')).toBeEnabled());
    fireEvent.click(button('Export…'));

    await waitFor(() => expect(commands.exportPack).toHaveBeenCalled());
    const [meta, selection, dest] = vi.mocked(commands.exportPack).mock.calls[0]!;
    expect(meta).toEqual({ name: 'The Gullet', version: '1.0.0', author: 'Mara', license: '' });
    expect([...selection.entityIds].sort()).toEqual(['q1', 'q2', 'q3']);
    expect(selection.mapIds).toHaveLength(1);
    expect(dest).toBe('/out/pack.zip');
    expect(vi.mocked(save).mock.calls[0]![0]).toMatchObject({
      defaultPath: 'The Gullet.taleward-pack.zip',
    });
    await waitFor(() => expect(spy).toHaveBeenCalledWith('Exported The Gullet to /out/pack.zip'));
  });

  it('does nothing when the save dialog is cancelled', async () => {
    setup();
    vi.mocked(save).mockResolvedValue(null);
    await openExport();
    type('Name', 'Pack');
    fireEvent.click(box('Quests'));
    await waitFor(() => expect(button('Export…')).toBeEnabled());

    fireEvent.click(button('Export…'));

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(commands.exportPack).not.toHaveBeenCalled();
  });

  it('needs a name and a version', async () => {
    setup();
    await openExport();
    fireEvent.click(box('Quests'));
    type('Name', 'Pack');
    expect(button('Export…')).toBeEnabled();

    type('Version', ' ');

    expect(button('Export…')).toBeDisabled();
  });

  it('shows a core error and keeps the dialog open', async () => {
    setup();
    vi.mocked(save).mockResolvedValue('/out/pack.zip');
    vi.mocked(commands.exportPack).mockRejectedValue({ kind: 'Io', detail: 'disk full' });
    await openExport();
    type('Name', 'Pack');
    fireEvent.click(box('Quests'));
    await waitFor(() => expect(button('Export…')).toBeEnabled());

    fireEvent.click(button('Export…'));

    expect(await screen.findByRole('alert')).toHaveTextContent('disk full');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('adds a search box to long sections and filters by it', async () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      noteBuilder({ id: `n${i}`, type: 'npc', name: `Villager ${i}` }),
    );
    installFakeCore({ entities: many });
    vi.mocked(commands.listMaps).mockResolvedValue([]);
    renderWithQuery(<PackCards />);
    await openExport('0 of 25');
    fireEvent.click(button('Show NPCs'));

    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search NPCs' }), {
      target: { value: 'villager 24' },
    });

    expect(screen.getAllByRole('checkbox', { name: /Villager/ })).toHaveLength(1);
  });

  it('only renders the visible part of a very long section', async () => {
    const many = Array.from({ length: 250 }, (_, i) =>
      noteBuilder({ id: `n${i}`, type: 'item', name: `Coin ${i}` }),
    );
    installFakeCore({ entities: many });
    vi.mocked(commands.listMaps).mockResolvedValue([]);
    renderWithQuery(<PackCards />);
    await openExport('0 of 250');

    fireEvent.click(button('Show Items'));

    await screen.findByRole('searchbox', { name: 'Search Items' });
    expect(screen.queryAllByRole('checkbox', { name: /Coin/ }).length).toBeLessThan(250);
  });

  it('stops with an error when a pending save failed', async () => {
    setup();
    autosaves.settled = false;
    const spy = vi.spyOn(toast, 'error');
    await openExport();
    type('Name', 'Pack');
    fireEvent.click(box('Quests'));
    await waitFor(() => expect(button('Export…')).toBeEnabled());

    fireEvent.click(button('Export…'));

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith(expect.stringMatching(/could not be saved/)),
    );
    expect(save).not.toHaveBeenCalled();
    expect(commands.exportPack).not.toHaveBeenCalled();
  });

  it('cannot be closed or repeated while the export runs, and still tells the outcome', async () => {
    setup();
    vi.mocked(save).mockResolvedValue('/out/pack.zip');
    let finish: () => void = () => {};
    vi.mocked(commands.exportPack).mockReturnValue(new Promise((r) => (finish = () => r(null))));
    const spy = vi.spyOn(toast, 'info');
    await openExport();
    type('Name', 'Pack');
    fireEvent.click(box('Quests'));
    await waitFor(() => expect(button('Export…')).toBeEnabled());

    fireEvent.click(button('Export…'));
    await waitFor(() => expect(commands.exportPack).toHaveBeenCalled());
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(button('Export…')).toBeDisabled();
    expect(button('Cancel')).toBeDisabled();
    finish();
    await waitFor(() => expect(spy).toHaveBeenCalledWith('Exported Pack to /out/pack.zip'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('drops the counts once nothing is ticked', async () => {
    setup();
    await openExport();
    fireEvent.click(box('Quests'));
    await screen.findByText(/3 entries/);

    fireEvent.click(box('Quests'));

    expect(screen.queryByText(/3 entries/)).not.toBeInTheDocument();
  });

  it('shows why a preview failed', async () => {
    setup();
    vi.mocked(commands.previewPackExport).mockRejectedValue({
      kind: 'InvalidPack',
      detail: 'a link chain loops',
    });
    await openExport();

    fireEvent.click(box('Quests'));

    expect(await screen.findByRole('alert')).toHaveTextContent('a link chain loops');
  });

  it('leaves the checkbox of an empty section unavailable', async () => {
    setup();
    await openExport();

    expect(box('Rules')).toBeDisabled();
  });

  it('ticks only the entries a search shows', async () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      noteBuilder({ id: `n${i}`, type: 'npc', name: `Villager ${i}` }),
    );
    installFakeCore({ entities: many });
    vi.mocked(commands.listMaps).mockResolvedValue([]);
    renderWithQuery(<PackCards />);
    await openExport('0 of 25');
    fireEvent.click(button('Show NPCs'));
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search NPCs' }), {
      target: { value: 'villager 2' },
    });

    fireEvent.click(box('NPCs'));

    // Villager 2 and 20 to 24.
    expect(screen.getByText('6 of 25')).toBeInTheDocument();
  });

  it('closes with Cancel', async () => {
    setup();
    await openExport();

    fireEvent.click(button('Cancel'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

const pack = (extra: Partial<PackPreview_Serialize> = {}): PackPreview_Serialize => ({
  meta: { name: 'The Gullet', version: '1.0.0', author: 'Mara Quill', license: 'CC-BY-4.0' },
  systemName: null,
  campaignSystem: 'Generic',
  counts: [
    { entityType: 'quest', count: 2 },
    { entityType: 'npc', count: 5 },
  ],
  maps: 1,
  images: 9,
  worldMapBecomesInteractive: false,
  ...extra,
});

async function openImport(preview: Partial<PackPreview_Serialize> = {}) {
  installFakeCore();
  vi.mocked(open).mockResolvedValue('/in/gullet.taleward-pack.zip');
  vi.mocked(commands.previewPackImport).mockResolvedValue(pack(preview));
  renderWithQuery(<PackCards />);
  fireEvent.click(button('Choose a pack…'));
  return screen.findByRole('dialog', { name: 'Import The Gullet?' });
}

describe('import dialog', () => {
  it('lists what the pack holds', async () => {
    const dialog = within(await openImport());

    expect(
      dialog.getByText((_, el) => el?.textContent === 'Version 1.0.0 · by Mara Quill · CC-BY-4.0'),
    ).toBeInTheDocument();
    expect(dialog.getByText('Quests').nextSibling).toHaveTextContent('2');
    expect(dialog.getByText('NPCs').nextSibling).toHaveTextContent('5');
    expect(dialog.getByText('Images').nextSibling).toHaveTextContent('9');
    expect(commands.previewPackImport).toHaveBeenCalledWith('/in/gullet.taleward-pack.zip');
  });

  it('does not open anything when the file choice is cancelled', async () => {
    installFakeCore();
    vi.mocked(open).mockResolvedValue(null);
    renderWithQuery(<PackCards />);

    fireEvent.click(button('Choose a pack…'));

    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('warns when the pack was made for another system', async () => {
    await openImport({ systemName: 'D&D 5e' });

    expect(screen.getByText(/Made for D&D 5e; this campaign uses Generic/)).toBeInTheDocument();
  });

  it('stays quiet when the system is the same', async () => {
    await openImport({ systemName: 'Generic' });

    expect(screen.queryByText(/Made for/)).not.toBeInTheDocument();
  });

  it('says a world map becomes an ordinary one', async () => {
    await openImport({ worldMapBecomesInteractive: true });

    expect(screen.getByText(/already has a world map/)).toBeInTheDocument();
  });

  it('imports, tells how much was added and reloads the campaign', async () => {
    await openImport();
    const result: PackImportResult = { entities: 8, maps: 1 };
    vi.mocked(commands.importPack).mockResolvedValue(result);
    const spy = vi.spyOn(toast, 'info');

    fireEvent.click(button('Import'));

    await waitFor(() => expect(spy).toHaveBeenCalledWith('Imported 8 entries and 1 map'));
    expect(commands.importPack).toHaveBeenCalledWith('/in/gullet.taleward-pack.zip');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows why a pack cannot be read', async () => {
    installFakeCore();
    vi.mocked(open).mockResolvedValue('/in/bad.zip');
    vi.mocked(commands.previewPackImport).mockRejectedValue({
      kind: 'InvalidPack',
      detail: 'entities.json is missing',
    });
    renderWithQuery(<PackCards />);

    fireEvent.click(button('Choose a pack…'));

    expect(await screen.findByRole('alert')).toHaveTextContent('entities.json is missing');
    expect(button('Import')).toBeDisabled();
  });

  it('cannot be closed while the import runs', async () => {
    const dialog = await openImport();
    let finish: (r: PackImportResult) => void = () => {};
    vi.mocked(commands.importPack).mockReturnValue(new Promise((r) => (finish = r)));

    fireEvent.click(button('Import'));
    await waitFor(() => expect(commands.importPack).toHaveBeenCalled());
    fireEvent.keyDown(dialog, { key: 'Escape' });

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(button('Cancel')).toBeDisabled();
    finish({ entities: 1, maps: 0 });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('does not read the pack again after importing it', async () => {
    await openImport();
    vi.mocked(commands.importPack).mockResolvedValue({ entities: 1, maps: 0 });

    fireEvent.click(button('Import'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    expect(commands.previewPackImport).toHaveBeenCalledTimes(1);
  });

  it('shows a failed import and stays open', async () => {
    await openImport();
    vi.mocked(commands.importPack).mockRejectedValue({ kind: 'InvalidPack', detail: 'bad map' });

    fireEvent.click(button('Import'));

    expect(await screen.findByRole('alert')).toHaveTextContent('bad map');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
