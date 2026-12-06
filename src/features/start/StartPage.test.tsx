import { fireEvent, screen, waitFor } from '@testing-library/react';
import { documentDir } from '@tauri-apps/api/path';
import { open } from '@tauri-apps/plugin-dialog';
import { commands, type AppError } from '../../bindings';
import { campaignFixture } from '../../test/fixtures';
import { chooseOption } from '../../test/chooseOption';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: vi.fn(),
  join: vi.fn((...parts: string[]) => Promise.resolve(parts.join('/'))),
}));

const builtIn = (id: string, name: string) => ({
  id,
  name,
  version: '1.0.0',
  author: 'Taleward',
  license: 'CC-BY-4.0',
  origin: 'builtIn' as const,
});

beforeEach(() => {
  vi.mocked(commands.getCampaign).mockResolvedValue(null);
  vi.mocked(commands.listSystems).mockResolvedValue({
    systems: [builtIn('generic', 'Generic'), builtIn('dnd5e', 'D&D 5e')],
    broken: [],
  });
  vi.mocked(commands.recentCampaigns).mockResolvedValue([]);
  vi.mocked(documentDir).mockResolvedValue('/docs');
});

async function renderStart() {
  const view = await renderWithProviders('/');
  await screen.findByText('/docs/Taleward');
  await waitFor(() => expect(screen.getByLabelText('Game system')).not.toBeEmptyDOMElement());
  return view;
}

const nameInput = () => screen.getByLabelText('Campaign name');
const createButton = () => screen.getByRole('button', { name: 'Create campaign' });

describe('start page: new campaign', () => {
  it('disables Create while the name is empty', async () => {
    await renderStart();

    expect(createButton()).toBeDisabled();
    fireEvent.change(nameInput(), { target: { value: '  Saga ' } });
    expect(createButton()).toBeEnabled();
  });

  it('creates the campaign with the chosen name, system and location, then opens it', async () => {
    vi.mocked(commands.createCampaign).mockResolvedValue(campaignFixture);
    vi.mocked(open).mockResolvedValue('/games');
    const { router } = await renderStart();

    fireEvent.change(nameInput(), { target: { value: '  Saga ' } });
    await chooseOption(screen.getByLabelText('Game system'), 'D&D 5e');
    fireEvent.click(screen.getByRole('button', { name: 'Choose a folder' }));
    await screen.findByText('/games');
    fireEvent.click(createButton());

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign'));
    expect(commands.createCampaign).toHaveBeenCalledWith('/games', 'Saga', 'dnd5e');
  });

  it('keeps the default location when the folder dialog is cancelled', async () => {
    vi.mocked(open).mockResolvedValue(null);
    await renderStart();

    fireEvent.click(screen.getByRole('button', { name: 'Choose a folder' }));

    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(screen.getByText('/docs/Taleward')).toBeInTheDocument();
  });

  it.each<[AppError, string]>([
    [{ kind: 'InvalidName' }, 'This name cannot be used as a folder name.'],
    [{ kind: 'FolderNotEmpty' }, 'A folder with this name already exists here'],
    [{ kind: 'UnknownSystem' }, 'This game system is not available.'],
    [{ kind: 'NoCampaignOpen' }, 'No campaign is open.'],
    [{ kind: 'Io', detail: 'disk full' }, 'Something went wrong: disk full'],
    [{ kind: 'Database', detail: 'locked' }, 'Something went wrong: locked'],
    [{ kind: 'NotFound', detail: 'x' }, 'This entry no longer exists.'],
    [{ kind: 'FolderInUse' }, 'This folder still holds entries or subfolders.'],
    [{ kind: 'NotInTrash' }, 'Only entries in the Trash can be deleted for good.'],
    [{ kind: 'InvalidInput', detail: 'weight' }, 'Some values are not valid: weight'],
    [{ kind: 'ReadOnlySystem' }, "Built-in systems can't be changed."],
  ])('shows %j as an alert in the New campaign panel', async (error, message) => {
    vi.mocked(commands.createCampaign).mockRejectedValue(error);
    await renderStart();

    fireEvent.change(nameInput(), { target: { value: 'Saga' } });
    fireEvent.click(createButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('shows an unexpected rejection as a generic message', async () => {
    vi.mocked(commands.createCampaign).mockRejectedValue('boom');
    await renderStart();

    fireEvent.change(nameInput(), { target: { value: 'Saga' } });
    fireEvent.click(createButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong: boom');
  });
});

describe('start page: open campaign', () => {
  it('opens the chosen folder and navigates to the campaign', async () => {
    vi.mocked(commands.openCampaign).mockResolvedValue(campaignFixture);
    vi.mocked(open).mockResolvedValue('/games/Saga');
    const { router } = await renderStart();

    fireEvent.click(screen.getByRole('button', { name: 'Choose folder…' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign'));
    expect(commands.openCampaign).toHaveBeenCalledWith('/games/Saga');
  });

  it('does nothing when the dialog is cancelled', async () => {
    vi.mocked(open).mockResolvedValue(null);
    await renderStart();

    fireEvent.click(screen.getByRole('button', { name: 'Choose folder…' }));

    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(commands.openCampaign).not.toHaveBeenCalled();
  });

  it('shows a NotACampaign error in the Open panel', async () => {
    vi.mocked(commands.openCampaign).mockRejectedValue({ kind: 'NotACampaign' });
    vi.mocked(open).mockResolvedValue('/games');
    await renderStart();

    fireEvent.click(screen.getByRole('button', { name: 'Choose folder…' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No campaign found in this folder.');
  });
});
