import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { open } from '@tauri-apps/plugin-dialog';
import { commands } from '../../bindings';
import { assetBuilder, noteBuilder } from '../../test/builders';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const lantern = assetBuilder({
  id: 'a1',
  fileName: 'lantern.png',
  usedBy: 2,
  createdAt: '2026-02-01T00:00:00Z',
});
const harbor = assetBuilder({
  id: 'a2',
  fileName: 'harbor.jpg',
  createdAt: '2026-03-01T00:00:00Z',
});

async function openNewForm(seed: Partial<FakeCore> = {}) {
  const core = installFakeCore({ assets: [lantern, harbor], ...seed });
  await renderWithProviders('/campaign/notes');
  fireEvent.click(await screen.findByRole('button', { name: 'New note' }));
  fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: 'With image' } });
  return core;
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('image field', () => {
  it('uploads a picked file and saves the note with its image', async () => {
    vi.mocked(open).mockResolvedValue('/pics/new.png');
    await openNewForm();

    click('Upload image');
    await screen.findByRole('button', { name: 'Remove' });
    click('Save');

    await waitFor(() =>
      expect(commands.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({ imageAssetId: 'asset-/pics/new.png' }),
      ),
    );
    expect(commands.importImages).toHaveBeenCalledWith(['/pics/new.png']);
    expect(screen.queryByText(/Already in the Collection/)).not.toBeInTheDocument();
  });

  it('tells the user when the uploaded image was already in the Collection', async () => {
    vi.mocked(open).mockResolvedValue('/pics/dup.png');
    await openNewForm({ knownPaths: new Set(['/pics/dup.png']) });

    click('Upload image');

    expect(
      await screen.findByText('Already in the Collection: reused the existing image.'),
    ).toBeInTheDocument();
  });

  it('does nothing when the file dialog is cancelled', async () => {
    vi.mocked(open).mockResolvedValue(null);
    await openNewForm();

    click('Upload image');

    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(commands.importImages).not.toHaveBeenCalled();
  });

  it('removes the chosen image', async () => {
    await openNewForm({ entities: [] });
    click('From Collection');
    fireEvent.click(await screen.findByRole('button', { name: 'lantern.png' }));
    click('Use image');

    click('Remove');

    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
  });
});

describe('collection dialog', () => {
  async function openCollection() {
    await openNewForm();
    click('From Collection');
    return screen.findByRole('dialog', { name: 'Collection' });
  }

  it('lists images newest first and filters by file name', async () => {
    const dialog = await openCollection();
    const tiles = await within(dialog).findAllByRole('button', { pressed: false });
    expect(
      tiles
        .map((t) => t.getAttribute('aria-label'))
        .filter(Boolean)
        .slice(0, 2),
    ).toEqual(['harbor.jpg', 'lantern.png']);

    fireEvent.change(within(dialog).getByLabelText('Search by file name'), {
      target: { value: 'lant' },
    });

    expect(within(dialog).getByRole('button', { name: 'lantern.png' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'harbor.jpg' })).not.toBeInTheDocument();
  });

  it('filters to unused images', async () => {
    const dialog = await openCollection();
    await within(dialog).findByRole('button', { name: 'lantern.png' });

    fireEvent.click(within(dialog).getByRole('button', { name: /Unused/ }));

    expect(within(dialog).queryByRole('button', { name: 'lantern.png' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'harbor.jpg' })).toBeInTheDocument();
  });

  it('shows the details of the selected image and uses it', async () => {
    const dialog = await openCollection();
    expect(within(dialog).getByRole('button', { name: 'Use image' })).toBeDisabled();

    fireEvent.click(await within(dialog).findByRole('button', { name: 'lantern.png' }));

    expect(within(dialog).getByText('214 KB')).toBeInTheDocument();
    expect(
      within(dialog).getByText('768×1024', { selector: 'span.flex span' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/^sha256 a100…0000$/)).toBeInTheDocument();
    expect(
      within(dialog).getByText('used by 2', { selector: 'span.flex span' }),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use image' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Collection' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
  });

  it('imports several images at once and selects the last one', async () => {
    vi.mocked(open).mockResolvedValue(['/pics/one.png', '/pics/two.png']);
    const dialog = await openCollection();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Import images…' }));

    const two = await within(dialog).findByRole('button', { name: 'two.png' });
    await waitFor(() => expect(two).toHaveAttribute('aria-pressed', 'true'));
    expect(commands.importImages).toHaveBeenCalledWith(['/pics/one.png', '/pics/two.png']);
  });

  it('says so when no image matches', async () => {
    const dialog = await openCollection();

    fireEvent.change(within(dialog).getByLabelText('Search by file name'), {
      target: { value: 'zzz' },
    });

    expect(within(dialog).getByText('No images found.')).toBeInTheDocument();
  });
});

describe('cards with images', () => {
  it('loads the thumbnail of the note image through the asset protocol', async () => {
    installFakeCore({
      assets: [lantern],
      entities: [noteBuilder({ name: 'Lit', imageAssetId: 'a1' })],
    });
    await renderWithProviders('/campaign/notes');

    const article = (await screen.findByRole('button', { name: 'Lit' })).closest(
      'article',
    ) as HTMLElement;

    await waitFor(() =>
      expect(article.querySelector('img')).toHaveAttribute(
        'src',
        'asset://localhost//c/assets/thumbs/a1_256.webp',
      ),
    );
  });
});
