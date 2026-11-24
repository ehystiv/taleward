import { I18nProvider } from '@lingui/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { i18n } from '../../app/i18n';
import { useLocaleStore } from '../../app/locale-store';
import { useTrashEntity } from '../entities/api';
import { placeBuilder } from '../../test/builders';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

async function renderPath(seed: Partial<FakeCore> = {}) {
  const core = installFakeCore(seed);
  const view = await renderWithProviders('/campaign/idea');
  fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Guided path' }));
  await screen.findByRole('list', { name: 'Steps' });
  return { core, ...view };
}

const rail = () => within(screen.getByRole('list', { name: 'Steps' }));
const railButton = (step: string) => rail().getByRole('button', { name: new RegExp(`^${step}`) });
const goTo = (step: string) => fireEvent.click(railButton(step));
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const transferButton = () => screen.getByRole('button', { name: 'Transfer' });

const blank = { name: '', text: '' };
const saveCases = [
  ['Setting', 'Description', 'Tidal town', { step: 'setting', text: 'Tidal town' }],
  ['Inciting incident', 'Name', 'The bells stop', { step: 'incident', name: 'The bells stop' }],
  ['Backstory', 'Description', 'An old treaty', { step: 'backstory', text: 'An old treaty' }],
  ['Antagonist', 'Look', 'Barnacled coat', { step: 'antagonist', look: 'Barnacled coat' }],
  ['Character hooks', 'Name', 'Hooks for four', { step: 'hooks', name: 'Hooks for four' }],
  [
    'Fork in the story',
    'Second outcome name',
    'Peace',
    { step: 'fork', outcomes: [blank, { name: 'Peace', text: '' }] },
  ],
  [
    'Five-room dungeon',
    'Room 3 details',
    'Cold hall',
    { step: 'dungeon', rooms: [blank, blank, { name: '', text: 'Cold hall' }, blank, blank] },
  ],
] as const;

describe('guided path steps', () => {
  it('marks the open step and checks the steps that created entities', async () => {
    await renderPath({
      entities: [placeBuilder({ id: 'p1' })],
      guidedCreated: { 1: ['p1'] },
    });

    expect(railButton('Setting')).toHaveTextContent('Transferred');
    expect(railButton('Setting')).toHaveAttribute('aria-current', 'step');
    expect(railButton('Backstory')).not.toHaveAttribute('aria-current');
  });

  it.each(saveCases)('saves the fields of %s', async (step, label, value, expected) => {
    await renderPath();
    goTo(step);

    fill(label, value);
    goTo(step === 'Backstory' ? 'Setting' : 'Backstory');

    await waitFor(() =>
      expect(commands.saveGuidedStep).toHaveBeenCalledWith(expect.objectContaining(expected)),
    );
  });

  it('adds a chip to the main field on a new line and focuses it', async () => {
    await renderPath();
    fill('Description', 'Docks');

    fireEvent.click(screen.getByRole('button', { name: 'A border fort running out of supplies' }));

    expect(screen.getByLabelText('Description')).toHaveValue(
      'Docks\nA border fort running out of supplies',
    );
    expect(screen.getByLabelText('Description')).toHaveFocus();
  });

  it('starts an empty field with the chip text alone', async () => {
    await renderPath();

    fireEvent.click(screen.getByRole('button', { name: 'A border fort running out of supplies' }));

    expect(screen.getByLabelText('Description')).toHaveValue(
      'A border fort running out of supplies',
    );
  });

  it('shows what the step has saved when it is opened again', async () => {
    await renderPath();
    fill('Name', 'Gullhaven');
    goTo('Backstory');
    await waitFor(() => expect(commands.saveGuidedStep).toHaveBeenCalled());

    goTo('Setting');

    expect(screen.getByLabelText('Name')).toHaveValue('Gullhaven');
  });
});

const transferCases = [
  ['Setting', [], false],
  ['Setting', [['Name', 'Gullhaven']], true],
  ['Setting', [['Name', '   ']], false],
  ['Fork in the story', [['First outcome name', 'War']], false],
  [
    'Fork in the story',
    [
      ['First outcome name', 'War'],
      ['Second outcome name', 'Peace'],
    ],
    true,
  ],
  ['Five-room dungeon', [['Room 1 name', 'Gate']], false],
  ['Five-room dungeon', [['Dungeon name', 'The Sunken Vault']], true],
] as const;

function TrashButton({ id }: { id: string }) {
  const trash = useTrashEntity();
  return <button onClick={() => trash.mutate(id)}>Trash it</button>;
}

describe('transfer', () => {
  it.each(transferCases)('on %s with %j, enabled is %s', async (step, fills, enabled) => {
    await renderPath();
    goTo(step);

    fills.forEach(([label, value]) => fill(label, value));

    expect(transferButton().hasAttribute('disabled')).toBe(!enabled);
  });

  it('describes what it creates under the button', async () => {
    await renderPath();

    expect(screen.getByText('Creates a Place.')).toBeInTheDocument();
  });

  it('waits for the pending save and runs once on a double click', async () => {
    await renderPath();
    let finishSave = () => {};
    vi.mocked(commands.saveGuidedStep).mockReturnValueOnce(
      new Promise((resolve) => (finishSave = () => resolve(null))),
    );
    fill('Name', 'Gullhaven');

    fireEvent.click(transferButton());
    fireEvent.click(transferButton());
    await waitFor(() => expect(commands.saveGuidedStep).toHaveBeenCalled());
    expect(commands.transferGuidedStep).not.toHaveBeenCalled();
    await act(async () => finishSave());

    await waitFor(() => expect(commands.transferGuidedStep).toHaveBeenCalledTimes(1));
    expect(commands.transferGuidedStep).toHaveBeenCalledWith(1, expect.anything());
  });

  it('does not transfer when the save fails', async () => {
    await renderPath();
    vi.mocked(commands.saveGuidedStep).mockRejectedValueOnce({ kind: 'Io', detail: 'disk full' });
    fill('Name', 'Gullhaven');

    fireEvent.click(transferButton());

    expect(await screen.findByText('Something went wrong: disk full')).toBeInTheDocument();
    expect(commands.transferGuidedStep).not.toHaveBeenCalled();
  });

  it.each([
    ['en', 'Transfer', 'Room'],
    ['it', 'Trasferisci', 'Stanza'],
  ] as const)('names unnamed rooms in %s', async (locale, button, room) => {
    await renderPath();
    goTo('Five-room dungeon');
    fill('Dungeon name', 'Vault');
    act(() => useLocaleStore.getState().setLocale(locale));

    fireEvent.click(screen.getByRole('button', { name: button }));

    await waitFor(() =>
      expect(commands.transferGuidedStep).toHaveBeenCalledWith(7, {
        roomNames: [1, 2, 3, 4, 5].map((n) => `${room} ${n}`),
      }),
    );
  });

  it('lists what was created, opens it, and allows another transfer once it is trashed', async () => {
    const { core, router } = await renderPath();
    fill('Name', 'Gullhaven');

    fireEvent.click(transferButton());
    expect(await screen.findByText('Transferred to Gullhaven')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Transfer' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Open Gullhaven/ }));

    expect(await screen.findByRole('dialog', { name: 'Gullhaven' })).toBeInTheDocument();

    core.entities[0]!.deletedAt = '2026-11-24T10:00:00Z';
    await router.navigate({ to: '/campaign/idea' });
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Guided path' }));
    expect(await screen.findByRole('button', { name: 'Transfer' })).toBeEnabled();
  });

  it('offers Transfer again, without a remount, when the created entity is trashed elsewhere', async () => {
    const { core, router } = await renderPath();
    fill('Name', 'Gullhaven');
    fireEvent.click(transferButton());
    await screen.findByText('Transferred to Gullhaven');
    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={router.options.context.queryClient}>
          <TrashButton id={core.entities[0]!.id} />
        </QueryClientProvider>
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trash it' }));

    expect(await screen.findByRole('button', { name: 'Transfer' })).toBeEnabled();
  });
});
