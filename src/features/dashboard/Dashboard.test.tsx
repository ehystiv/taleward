import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import {
  factionBuilder,
  itemBuilder,
  journalBuilder,
  noteBuilder,
  npcBuilder,
  placeBuilder,
  questBuilder,
  ruleBuilder,
  spellBuilder,
} from '../../test/builders';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { campaignFixture } from '../../test/fixtures';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

async function renderDashboard(seed: Partial<FakeCore> = {}) {
  const core = installFakeCore(seed);
  vi.mocked(commands.advanceTime).mockResolvedValue(core.campaign);
  const view = await renderWithProviders('/campaign');
  await screen.findByRole('heading', { name: 'Campaign at a glance' });
  return view;
}

const tileOf = (name: string) =>
  within(screen.getByRole('region', { name: 'Campaign at a glance' }))
    .getByRole('link', { name })
    .closest('li')!;
const gameDate = { kind: 'game' as const, year: 1, month: 1, day: 1, hour: 8, minute: 0 };

describe('time strip', () => {
  it('shows weekday, date, time and weather', async () => {
    await renderDashboard({
      campaign: { ...campaignFixture, weather: { kind: 'rain', note: null } },
    });

    const strip = screen.getByRole('region', { name: 'In-game time' });
    expect(strip).toHaveTextContent('Monday, 1 January 1');
    expect(strip).toHaveTextContent('08:00');
    expect(strip).toHaveTextContent('Rain');
  });

  it('opens the time dialog from the date', async () => {
    await renderDashboard();

    fireEvent.click(
      within(screen.getByRole('region', { name: 'In-game time' })).getByRole('button', {
        name: 'Change date, time and weather',
      }),
    );

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it.each([
    ['1 hour', 60],
    ['1 day', 1440],
  ])('advances time by %s', async (name, minutes) => {
    await renderDashboard();

    fireEvent.click(
      within(screen.getByRole('region', { name: 'In-game time' })).getByRole('button', { name }),
    );

    await waitFor(() => expect(commands.advanceTime).toHaveBeenCalledWith(minutes));
  });
});

describe('section tiles', () => {
  it('shows each count and links to its section', async () => {
    await renderDashboard({
      entities: [noteBuilder({ name: 'A' }), noteBuilder({ name: 'B' })],
    });

    const tile = tileOf('Notes');
    expect(tile).toHaveTextContent('2');
    expect(within(tile).getByRole('link', { name: 'Notes' })).toHaveAttribute(
      'href',
      '/campaign/notes',
    );
  });

  // Every section opens its create form through the one-shot `new` param.
  it.each([
    ['Quests', 'New quest', questBuilder()],
    ['Journal', 'New journal entry', journalBuilder(gameDate)],
    ['NPCs', 'New NPC', npcBuilder()],
    ['Factions', 'New faction', factionBuilder()],
    ['Places', 'New place', placeBuilder()],
    ['Items', 'New item', itemBuilder()],
    ['Weapons & Spells', 'New weapon or spell', spellBuilder('weapon')],
    ['Notes', 'New note', noteBuilder()],
    ['Rules', 'New rule', ruleBuilder()],
  ])('the + of %s opens its create form', async (section, button, entity) => {
    const { router } = await renderDashboard({ entities: [entity] });

    fireEvent.click(within(tileOf(section)).getByRole('link', { name: button }));

    expect(await screen.findByRole('dialog', { name: /^New / })).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('new'));
  });

  it('prompts to create the first entry of an empty section', async () => {
    await renderDashboard();

    const tile = tileOf('Rules');
    expect(within(tile).getByText('No house rules yet')).toBeInTheDocument();
    fireEvent.click(within(tile).getByRole('link', { name: 'Write the first rule' }));

    expect(await screen.findByRole('dialog', { name: /^New / })).toBeInTheDocument();
  });

  it('does not reopen the form when going back', async () => {
    const { router } = await renderDashboard({ entities: [noteBuilder()] });
    fireEvent.click(within(tileOf('Notes')).getByRole('link', { name: 'New note' }));
    const dialog = await screen.findByRole('dialog', { name: /^New / });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    router.history.back();

    await screen.findByRole('heading', { name: 'Campaign at a glance' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('active quests', () => {
  it('lists active quests with category, progress and reward, and opens the sheet', async () => {
    await renderDashboard({
      entities: [
        questBuilder(
          {
            category: 'side',
            reward: '120 silver',
            objectives: [
              { id: 'o1', text: 'One', done: true },
              { id: 'o2', text: 'Two', done: false },
            ],
          },
          { name: 'Debts' },
        ),
        questBuilder({ status: 'completed' }, { name: 'Old bell' }),
      ],
    });

    const row = await screen.findByRole('button', { name: /Debts/ });
    expect(row).toHaveTextContent('Side');
    expect(row).toHaveTextContent('1/2 objectives');
    expect(row).toHaveTextContent('Reward: 120 silver');
    expect(screen.queryByText('Old bell')).not.toBeInTheDocument();

    fireEvent.click(row);

    expect(await screen.findByRole('dialog', { name: 'Debts' })).toBeInTheDocument();
  });

  it('shows an empty state and a link to all quests', async () => {
    await renderDashboard();

    expect(screen.getByText('No active quests.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All quests' })).toHaveAttribute(
      'href',
      '/campaign/quests',
    );
  });
});

describe('latest journal entry', () => {
  it('shows title, date and body, and opens the full entry', async () => {
    await renderDashboard({
      entities: [
        journalBuilder(gameDate, {
          name: 'The tide gate',
          body: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Down they went.' }] }],
          },
        }),
      ],
    });

    expect(await screen.findByRole('heading', { name: 'The tide gate' })).toBeInTheDocument();
    expect(screen.getByText('Down they went.')).toBeInTheDocument();
    expect(screen.getByText('1 January 1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Read full entry' }));

    expect(await screen.findByRole('dialog', { name: 'The tide gate' })).toBeInTheDocument();
  });

  it('shows an empty state without entries', async () => {
    await renderDashboard();

    expect(screen.getByText('No journal entries yet.')).toBeInTheDocument();
  });
});

describe('freshness', () => {
  it('refreshes the quest progress after an objective is toggled in the sheet', async () => {
    await renderDashboard({
      entities: [questBuilder({ objectives: [{ id: 'o1', text: 'Find it', done: false }] })],
    });
    fireEvent.click(await screen.findByRole('button', { name: /Debts in Saltmarket/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Debts in Saltmarket' });

    fireEvent.click(await within(sheet).findByRole('checkbox', { name: 'Find it' }));
    fireEvent.keyDown(sheet, { key: 'Escape' });
    fireEvent.click(await screen.findByRole('link', { name: 'Dashboard' }));

    expect(await screen.findByText('1/1 objectives')).toBeInTheDocument();
  });
});
