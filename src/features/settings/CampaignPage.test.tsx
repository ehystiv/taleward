import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { useLocaleStore } from '../../app/locale-store';
import { assetBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { chooseOption } from '../../test/chooseOption';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const save = () => screen.getByRole('button', { name: 'Save' });
const nameField = () => screen.getByLabelText('Campaign name');

async function renderPage() {
  const core = installFakeCore({ assets: [assetBuilder({ id: 'a1', name: 'harbor.png' })] });
  const view = await renderWithProviders('/campaign/settings');
  await screen.findByRole('heading', { name: 'Campaign' });
  return { core, ...view };
}

describe('Settings: Campaign page', () => {
  afterEach(() => useLocaleStore.getState().setLocale('en'));

  it('is the first settings page and shows the name and the folder', async () => {
    const { router } = await renderPage();

    expect(router.state.location.pathname).toBe('/campaign/settings/campaign');
    expect(nameField()).toHaveValue('The Drowned Lantern');
    expect(screen.getByText('/campaigns/The Drowned Lantern')).toBeInTheDocument();
  });

  it('renames the campaign with the trimmed name', async () => {
    await renderPage();

    fireEvent.change(nameField(), { target: { value: '  Saga ' } });
    fireEvent.click(save());

    await waitFor(() => expect(commands.renameCampaign).toHaveBeenCalledWith('Saga'));
  });

  it.each([
    ['unchanged', 'The Drowned Lantern'],
    ['empty', '   '],
  ])('blocks Save while the name is %s', async (_case, value) => {
    await renderPage();

    fireEvent.change(nameField(), { target: { value } });

    expect(save()).toBeDisabled();
  });

  it('switches the language at once and remembers it', async () => {
    await renderPage();

    await chooseOption(screen.getByRole('combobox', { name: 'Language' }), 'Italiano');

    expect(useLocaleStore.getState().locale).toBe('it');
    await waitFor(() => expect(commands.setLocale).toHaveBeenCalledWith('it'));
  });

  it('sets a background from the Collection and removes it again', async () => {
    const { core } = await renderPage();
    vi.mocked(commands.setBackground).mockImplementation(async (assetId) => {
      core.campaign = { ...core.campaign, backgroundAssetId: assetId };
      return core.campaign;
    });

    fireEvent.click(screen.getByRole('button', { name: 'From Collection' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('button', { name: 'harbor.png' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use image' }));

    await waitFor(() => expect(commands.setBackground).toHaveBeenCalledWith('a1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(commands.setBackground).toHaveBeenLastCalledWith(null));
  });
});
