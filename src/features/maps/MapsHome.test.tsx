import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { open } from '@tauri-apps/plugin-dialog';
import { commands, type MapSummary_Serialize } from '../../bindings';
import { assetBuilder, folderBuilder, placeBuilder } from '../../test/builders';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { mapBuilder, mapSummaryBuilder } from '../../test/mapBuilders';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/event', () => ({ listen: () => Promise.resolve(() => {}) }));

interface Seed extends Partial<FakeCore> {
  maps?: MapSummary_Serialize[];
  /** The Place of the world map when it is in the Trash. */
  trashedWorld?: string | null;
}

async function renderHome({ maps = [], trashedWorld = null, ...core }: Seed = {}) {
  installFakeCore(core);
  vi.mocked(commands.listMaps).mockResolvedValue(maps);
  vi.mocked(commands.worldMapInTrash).mockResolvedValue(trashedWorld);
  vi.mocked(commands.createMap).mockImplementation((input) =>
    Promise.resolve(mapBuilder({ id: 'created', name: input.name ?? 'Linked' })),
  );
  vi.mocked(commands.updateMap).mockResolvedValue(mapBuilder());
  vi.mocked(commands.moveMap).mockResolvedValue(mapBuilder());
  vi.mocked(commands.trashMap).mockResolvedValue(null);
  const view = await renderWithProviders('/campaign/map');
  await screen.findByRole('heading', { name: 'Map Mode' });
  return view;
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const world = () => mapSummaryBuilder({ kind: 'world', name: 'The Shattered Coast' });
const crypt = () => mapSummaryBuilder({ name: 'Crypt', isCombat: true, width: 600, height: 400 });

/** Picks the first Collection image in the open "New map" dialog. */
async function pickFromCollection(fileName: string) {
  click('Collection');
  fireEvent.click(await screen.findByRole('button', { name: fileName }));
  click('Use image');
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Collection' })).toBeNull());
}

describe('map home', () => {
  it('prompts to create the world map when there is none', async () => {
    await renderHome();

    expect(screen.getByText(/No world map yet/)).toBeInTheDocument();
    click('Create world map');
    expect(await screen.findByRole('radio', { name: /World map/ })).toBeChecked();
  });

  it('shows the world map with Edit and Open', async () => {
    const realm = world();
    const { router } = await renderHome({ maps: [realm] });

    const banner = screen.getByRole('region', { name: 'World map' });
    expect(within(banner).getByRole('heading', { name: realm.name })).toBeInTheDocument();
    fireEvent.click(within(banner).getByRole('button', { name: `Open ${realm.name}` }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/campaign/map/${realm.id}`));
  });

  it('offers Restore when the world map is in the Trash and no new one', async () => {
    await renderHome({ trashedWorld: 'place-world' });
    vi.mocked(commands.restoreEntity).mockResolvedValue(placeBuilder());

    expect(screen.queryByRole('button', { name: 'Create world map' })).not.toBeInTheDocument();
    click('Restore');

    await waitFor(() => expect(commands.restoreEntity).toHaveBeenCalledWith('place-world'));
  });

  it('lists maps with their size and combat badge, and opens one on click', async () => {
    const map = crypt();
    const { router } = await renderHome({ maps: [map, world()] });

    const card = screen.getByRole('article');
    expect(within(card).getByText('600 × 400 px')).toBeInTheDocument();
    expect(within(card).getByText('Combat')).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'Crypt' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/campaign/map/${map.id}`));
  });

  it('filters maps by name', async () => {
    await renderHome({ maps: [crypt(), mapSummaryBuilder({ name: 'Harbor' })] });

    type('Search maps', 'har');

    expect(screen.queryByText('Crypt')).not.toBeInTheDocument();
    expect(screen.getByText('Harbor')).toBeInTheDocument();
  });

  it('shows only the maps of the selected folder', async () => {
    const folder = folderBuilder({ scope: 'map', name: 'Dungeons' });
    await renderHome({
      folders: [folder],
      maps: [
        mapSummaryBuilder({ name: 'Crypt', folderId: folder.id }),
        mapSummaryBuilder({ name: 'Harbor' }),
      ],
    });

    fireEvent.click(screen.getByRole('treeitem', { name: /Dungeons/ }));

    expect(screen.getByText('Crypt')).toBeInTheDocument();
    expect(screen.queryByText('Harbor')).not.toBeInTheDocument();
  });

  it('moves a map to a folder', async () => {
    const folder = folderBuilder({ scope: 'map', name: 'Dungeons' });
    const map = crypt();
    await renderHome({ folders: [folder], maps: [map] });

    click('Move Crypt');
    fireEvent.click(screen.getByRole('radio', { name: 'Dungeons' }));
    click('Move');

    await waitFor(() => expect(commands.moveMap).toHaveBeenCalledWith(map.id, folder.id, null));
  });

  it('trashes a map after a confirmation that mentions its Place', async () => {
    const map = crypt();
    await renderHome({ maps: [map] });

    click('Delete Crypt');
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/its Place will be moved to the Trash/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete map' }));

    await waitFor(() => expect(commands.trashMap).toHaveBeenCalledWith(map.id));
  });

  it('edits the name, kind, combat flag and folder of a map', async () => {
    const map = crypt();
    await renderHome({ maps: [map] });

    click('Edit Crypt');
    type('Name', 'Lower Crypt');
    fireEvent.click(screen.getByRole('switch', { name: 'Combat map' }));
    click('Save');

    await waitFor(() =>
      expect(commands.updateMap).toHaveBeenCalledWith(map.id, {
        name: 'Lower Crypt',
        kind: 'interactive',
        isCombat: false,
        folderId: null,
      }),
    );
  });
});

describe('new map dialog', () => {
  const image = assetBuilder({ id: 'a1', name: 'cave.png', width: 4200, height: 3000 });

  it('creates a map with a new place and opens it', async () => {
    const { router } = await renderHome({ assets: [image] });
    click('New map');
    await screen.findByRole('dialog', { name: 'New map' });

    await pickFromCollection('cave.png');
    expect(screen.getByText('4200 × 3000 px')).toBeInTheDocument();
    type('Name', ' Gullet ');
    fireEvent.click(screen.getByRole('switch', { name: 'Combat map' }));
    click('Create map');

    await waitFor(() =>
      expect(commands.createMap).toHaveBeenCalledWith({
        imageAssetId: 'a1',
        name: 'Gullet',
        placeId: null,
        kind: 'interactive',
        isCombat: true,
        folderId: null,
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign/map/created'));
  });

  it('uploads the image with the file picker', async () => {
    vi.mocked(open).mockResolvedValue('/img/cave.png');
    await renderHome();
    click('New map');

    click('Upload image');

    expect(await screen.findByText(/× .* px/)).toBeInTheDocument();
  });

  it('links an existing place that has no map yet, keeping the place name', async () => {
    const free = placeBuilder({ name: 'Harbor' });
    const taken = placeBuilder({ name: 'Crypt' });
    await renderHome({
      assets: [image],
      entities: [free, taken],
      maps: [mapSummaryBuilder({ name: 'Crypt', placeId: taken.id })],
    });
    click('New map');
    await pickFromCollection('cave.png');

    click('Existing place');
    const picker = screen.getByRole('combobox', { name: 'Existing place' });
    fireEvent.keyDown(picker, { key: 'Enter' });
    expect(screen.queryByRole('option', { name: 'Crypt' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('option', { name: 'Harbor' }));
    expect(screen.getByLabelText('Name')).toHaveValue('Harbor');
    click('Create map');

    await waitFor(() =>
      expect(commands.createMap).toHaveBeenCalledWith(
        expect.objectContaining({ imageAssetId: 'a1', name: null, placeId: free.id }),
      ),
    );
  });

  it('cannot be created without an image', async () => {
    await renderHome();
    click('New map');

    type('Name', 'Gullet');

    expect(screen.getByRole('button', { name: 'Create map' })).toBeDisabled();
  });

  it.each([
    {
      case: 'a world map exists',
      seed: { maps: [world()] },
      note: 'Already set: The Shattered Coast.',
    },
    {
      case: 'the world map is in the Trash',
      seed: { trashedWorld: 'place-world' },
      note: 'The world map is in the Trash. Restore it first.',
    },
  ])('disables the world kind when $case', async ({ seed, note }) => {
    await renderHome(seed);
    click('New map');

    const worldKind = await screen.findByRole('radio', { name: /World map/ });

    expect(worldKind).toBeDisabled();
    expect(within(worldKind).getByText(note)).toBeInTheDocument();
  });

  it('turns combat off and disables it for a world map', async () => {
    await renderHome();
    click('New map');
    const combat = await screen.findByRole('switch', { name: 'Combat map' });
    fireEvent.click(combat);
    expect(combat).toBeChecked();

    fireEvent.click(screen.getByRole('radio', { name: /World map/ }));

    expect(combat).not.toBeChecked();
    expect(combat).toBeDisabled();
  });
});
