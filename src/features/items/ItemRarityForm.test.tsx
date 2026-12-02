import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type BoxColor } from '../../bindings';
import { defaultRarities } from '../../test/fixtures';
import { itemBuilder, systemBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

type Seed = ReturnType<typeof itemBuilder>;

const rarity = (key: string, label: string) => ({ key, label, color: 'teal' as BoxColor });
const junkSystem = (rarities = [rarity('junk', 'Junk'), rarity('common', 'Common')]) =>
  systemBuilder({ rarities });

async function renderWith(system = junkSystem(), entities: Seed[] = []) {
  installFakeCore({ entities, library: [system], system });
  await renderWithProviders('/campaign/items');
  await screen.findByRole('heading', { name: 'Items' });
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const select = () => screen.getByLabelText('Rarity') as HTMLSelectElement;
const optionTexts = () =>
  within(select())
    .getAllByRole('option')
    .map((o) => o.textContent);

describe('item form rarity select', () => {
  it('lists "No rarity" first, then the rarities in system order', async () => {
    await renderWith();

    click('New item');
    await screen.findByRole('option', { name: 'Junk' });

    expect(optionTexts()).toEqual(['No rarity', 'Junk', 'Common']);
  });

  it('is disabled with a hint when the system has no rarities', async () => {
    await renderWith(junkSystem([]));

    click('New item');

    expect(await screen.findByText('This game system has no rarities.')).toBeInTheDocument();
    expect(select()).toBeDisabled();
    expect(optionTexts()).toEqual(['No rarity']);
  });

  it('offers an orphan current value last and saves it unchanged', async () => {
    const base = itemBuilder({ name: 'Sunblade' });
    const orphan = { ...base, data: { ...base.data, rarity: 'very_rare' } as Seed['data'] };
    await renderWith(junkSystem(), [orphan]);

    click('Edit Sunblade');
    await screen.findByRole('option', { name: 'Junk' });

    expect(optionTexts()).toEqual([
      'No rarity',
      'Junk',
      'Common',
      'very_rare (not in this system)',
    ]);
    expect(select()).toHaveValue('very_rare');
    fireEvent.change(screen.getByLabelText(/^Value/), { target: { value: '5' } });
    click('Save');
    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(vi.mocked(commands.updateEntity).mock.lastCall![1].data).toMatchObject({
      rarity: 'very_rare',
    });
  });

  it('lets an orphan in a system without rarities be cleared to "No rarity"', async () => {
    const base = itemBuilder({ name: 'Sunblade' });
    const orphan = { ...base, data: { ...base.data, rarity: 'very_rare' } as Seed['data'] };
    await renderWith(junkSystem([]), [orphan]);

    click('Edit Sunblade');
    await screen.findByRole('option', { name: 'very_rare (not in this system)' });
    expect(select()).toBeEnabled();
    fireEvent.change(select(), { target: { value: '' } });
    click('Save');

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(vi.mocked(commands.updateEntity).mock.lastCall![1].data).toMatchObject({
      rarity: null,
    });
  });

  it('ties the empty-system hint to the select', async () => {
    await renderWith(junkSystem([]));

    click('New item');

    const hint = await screen.findByText('This game system has no rarities.');
    expect(select()).toHaveAccessibleDescription(hint.textContent!);
  });

  it('shows no hint and no orphan while the system loads', async () => {
    const base = itemBuilder({ name: 'Sunblade' });
    const stored = { ...base, data: { ...base.data, rarity: 'common' } as Seed['data'] };
    installFakeCore({ entities: [stored] });
    vi.mocked(commands.getCampaignSystem).mockReturnValue(new Promise(() => {}));
    await renderWithProviders('/campaign/items');
    await screen.findByRole('heading', { name: 'Items' });

    click('Edit Sunblade');

    await screen.findByLabelText('Rarity');
    expect(optionTexts()).toEqual(['No rarity']);
    expect(screen.queryByText('This game system has no rarities.')).not.toBeInTheDocument();
  });

  it('falls back to the default rarities when the system cannot be read', async () => {
    installFakeCore();
    vi.mocked(commands.getCampaignSystem).mockRejectedValue({ type: 'unknownSystem' });
    await renderWithProviders('/campaign/items');
    await screen.findByRole('heading', { name: 'Items' });

    click('New item');

    await screen.findByRole('option', { name: 'Common' });
    expect(optionTexts()).toEqual(['No rarity', ...defaultRarities.map((r) => r.label)]);
  });
});
