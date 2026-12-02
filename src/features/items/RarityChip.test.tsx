import { act, fireEvent, screen } from '@testing-library/react';
import { commands, type BoxColor } from '../../bindings';
import { useLocaleStore } from '../../app/locale-store';
import { itemBuilder, systemBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

type Seed = ReturnType<typeof itemBuilder>;

const item = (rarity: string | null): Seed => {
  const base = itemBuilder({ name: 'Tide key' });
  return { ...base, data: { ...base.data, rarity } as Seed['data'] };
};

async function renderCard(entity: Seed, core: Parameters<typeof installFakeCore>[0] = {}) {
  installFakeCore({ entities: [entity], ...core });
  await renderWithProviders('/campaign/items');
  await screen.findByRole('button', { name: 'Tide key' });
}

const useItalian = () => act(() => useLocaleStore.getState().setLocale('it'));
const dotOf = (chip: HTMLElement) => chip.querySelector('span');

afterEach(() => useLocaleStore.getState().setLocale('en'));

describe('rarity chip of a built-in system', () => {
  it.each<[string, string, string]>([
    ['common', 'Comune', '--cat-quest'],
    ['uncommon', 'Non comune', '--sec-gear'],
    ['rare', 'Raro', '--cat-npc'],
    ['very_rare', 'Molto raro', '--act-duplicate'],
    ['legendary', 'Leggendario', '--act-move'],
    ['artifact', 'Artefatto', '--cat-item'],
  ])('shows %s as "%s" with its BoxColor dot', async (key, label, token) => {
    await renderCard(item(key));

    useItalian();

    const chip = await screen.findByText(label);
    expect(dotOf(chip)).toHaveAttribute('style', expect.stringContaining(token));
  });
});

describe('rarity chip of a user system', () => {
  it('shows the label verbatim, even for a default key, in any language', async () => {
    const mine = systemBuilder({
      rarities: [{ key: 'rare', label: 'Rare', color: 'violet' as BoxColor }],
    });
    await renderCard(item('rare'), { library: [mine], system: mine });

    useItalian();

    expect(await screen.findByText('Rare')).toBeInTheDocument();
    expect(screen.queryByText('Raro')).not.toBeInTheDocument();
  });
});

describe('rarity chip of an orphan key', () => {
  const mine = systemBuilder({
    rarities: [{ key: 'relic', label: 'Relic', color: 'violet' as BoxColor }],
  });

  it('shows the raw key without a dot and says so to screen readers', async () => {
    await renderCard(item('very_rare'), { library: [mine], system: mine });

    const chip = await screen.findByText('very_rare');

    expect(dotOf(chip)).toHaveTextContent(', not in this game system');
    expect(chip.querySelector('[style]')).toBeNull();
  });

  it('explains itself in a tooltip', async () => {
    await renderCard(item('very_rare'), { library: [mine], system: mine });

    fireEvent.focus(await screen.findByText('very_rare'));

    const [tip] = await screen.findAllByRole('tooltip');
    expect(tip).toHaveTextContent(
      '"very_rare" is not in this game system. The item keeps it until you pick another rarity.',
    );
  });
});

describe('rarity chip while the system loads', () => {
  it('is left out until the system is known', async () => {
    installFakeCore({ entities: [item('rare')] });
    vi.mocked(commands.getCampaignSystem).mockReturnValue(new Promise(() => {}));

    await renderWithProviders('/campaign/items');
    await screen.findByRole('button', { name: 'Tide key' });

    expect(screen.queryByText('Rare')).not.toBeInTheDocument();
  });
});

describe('rarity chip when the system cannot be read', () => {
  it('shows the translated default label', async () => {
    installFakeCore({ entities: [item('rare')] });
    vi.mocked(commands.getCampaignSystem).mockRejectedValue({ type: 'unknownSystem' });
    await renderWithProviders('/campaign/items');
    await screen.findByRole('button', { name: 'Tide key' });

    useItalian();

    expect(await screen.findByText('Raro')).toBeInTheDocument();
  });
});
