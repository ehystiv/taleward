import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type QuestData_Serialize } from '../../bindings';
import { questBuilder } from '../../test/builders';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { chooseOption } from '../../test/chooseOption';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

type Seed = ReturnType<typeof questBuilder>;

const quest = (name: string, data: Partial<QuestData_Serialize> = {}, id?: string): Seed =>
  questBuilder(data, { name, ...(id ? { id } : {}) });

async function renderQuests(entities: Seed[] = [], seed: Partial<FakeCore> = {}) {
  const core = installFakeCore({ entities, ...seed });
  await renderWithProviders('/campaign/quests');
  await screen.findByRole('heading', { name: 'Quests' });
  return core;
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const tab = (name: string | RegExp) => fireEvent.click(screen.getByRole('tab', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function openSheet(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
  const sheet = await screen.findByRole('dialog', { name });
  await within(sheet).findByText('Description');
  return sheet;
}

const objectives = [
  { id: 'o1', text: 'Find the ledger', done: true },
  { id: 'o2', text: 'Burn the ledger', done: false },
];

describe('status tabs', () => {
  const seeded = () => [
    quest('Debts', { status: 'active' }),
    quest('Old bell', { status: 'completed' }),
    quest('Lost cove', { status: 'failed' }),
    quest('Second debt', { status: 'active' }),
  ];

  it('counts quests per status', async () => {
    await renderQuests(seeded());

    expect(await screen.findByRole('tab', { name: 'Active 2' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: 'Completed 1' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Failed 1' })).toBeInTheDocument();
  });

  it.each([
    ['Completed', ['Old bell'], ['Debts', 'Lost cove']],
    ['Failed', ['Lost cove'], ['Debts', 'Old bell']],
    ['Active', ['Debts', 'Second debt'], ['Old bell', 'Lost cove']],
  ])('shows only the %s quests on its tab', async (name, shown, hidden) => {
    await renderQuests(seeded());
    await screen.findByRole('button', { name: 'Debts' });

    tab(new RegExp(`^${name}`));

    for (const title of shown) expect(screen.getByRole('button', { name: title })).toBeVisible();
    for (const title of hidden) {
      expect(screen.queryByRole('button', { name: title })).not.toBeInTheDocument();
    }
  });
});

describe('quest card and table', () => {
  it('shows category, objectives progress and XP on the card', async () => {
    await renderQuests([quest('Debts', { objectives, xp: 450 })]);

    const chip = (await screen.findByText('Main')).closest('span')!;

    expect(chip.querySelector('span')).toHaveAttribute(
      'style',
      expect.stringContaining('--quest-main'),
    );
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByText('450 XP')).toBeInTheDocument();
  });

  it('offers Complete only on active quests', async () => {
    await renderQuests([quest('Debts'), quest('Old bell', { status: 'completed' })]);
    await screen.findByRole('button', { name: 'Complete Debts' });

    tab(/^Completed/);

    expect(screen.queryByRole('button', { name: /^Complete / })).not.toBeInTheDocument();
  });

  it('lists category, objectives and XP columns in the table', async () => {
    await renderQuests([quest('Debts', { objectives, xp: 450 })]);
    await screen.findByText('Debts');

    click('Table view');

    const table = screen.getByRole('table');
    for (const name of ['Category', 'Objectives', 'XP', 'Folder', 'Updated']) {
      expect(within(table).getByRole('columnheader', { name })).toBeInTheDocument();
    }
    expect(within(table).getByText('450 XP')).toBeInTheDocument();
  });
});

describe('quest sheet', () => {
  it.each([
    ['Failed', 'failed'],
    ['Active', 'active'],
  ] as const)('applies %s immediately and keeps the sheet open', async (label, status) => {
    const from = status === 'failed' ? 'active' : 'failed';
    await renderQuests([quest('Debts', { status: from })]);
    if (from === 'failed') tab(/^Failed/);
    const sheet = await openSheet('Debts');

    fireEvent.click(within(sheet).getByRole('button', { name: label }));

    await waitFor(() =>
      expect(commands.setQuestStatus).toHaveBeenCalledWith(expect.any(String), status),
    );
    expect(await within(sheet).findByRole('button', { name: label })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('tab', { selected: true, hidden: true })).toHaveTextContent(
      status === 'failed' ? 'Failed' : 'Active',
    );
  });

  it('ticks an objective straight from the sheet', async () => {
    await renderQuests([quest('Debts', { objectives })]);
    const sheet = await openSheet('Debts');
    const box = within(sheet).getByRole('checkbox', { name: 'Burn the ledger' });
    expect(box).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(box);

    await waitFor(() => expect(box).toHaveAttribute('aria-checked', 'true'));
    expect(commands.toggleObjective).toHaveBeenCalledWith(expect.any(String), 'o2');
  });

  it('shows reward and XP only when set', async () => {
    await renderQuests([quest('Debts', { reward: 'A silver key', xp: 450 })]);

    const sheet = await openSheet('Debts');

    expect(within(sheet).getByText('A silver key')).toBeInTheDocument();
    expect(within(sheet).getByText('450 XP')).toBeInTheDocument();
  });
});

describe('completing a quest', () => {
  async function startCompleting() {
    const core = await renderQuests([quest('Debts', { objectives })]);
    click('Complete Debts');
    const dialog = await screen.findByRole('dialog', { name: 'Complete "Debts"' });
    return { core, dialog };
  }

  it('Done completes the quest without creating another', async () => {
    const { core, dialog } = await startCompleting();

    fireEvent.click(within(dialog).getByRole('button', { name: /Complete only/ }));

    await waitFor(() =>
      expect(commands.completeQuest).toHaveBeenCalledWith(expect.any(String), null),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(core.entities).toHaveLength(1);
    expect(await screen.findByRole('tab', { name: 'Completed 1' })).toBeInTheDocument();
  });

  it('Esc cancels without completing', async () => {
    await startCompleting();

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(commands.completeQuest).not.toHaveBeenCalled();
  });

  it('completing from the sheet asks how to close it', async () => {
    await renderQuests([quest('Debts')]);
    const sheet = await openSheet('Debts');

    fireEvent.click(within(sheet).getByRole('button', { name: 'Completed' }));

    expect(await screen.findByRole('dialog', { name: 'Complete "Debts"' })).toBeInTheDocument();
    expect(commands.setQuestStatus).not.toHaveBeenCalled();
  });

  it('Continue opens the new quest linked to the old one, navigable both ways', async () => {
    const { core, dialog } = await startCompleting();

    fireEvent.click(within(dialog).getByRole('button', { name: /Complete and continue/ }));

    expect(await screen.findByRole('dialog', { name: 'Edit quest' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Name/)).toHaveValue('Debts (continued)');
    expect(core.questLinks).toEqual([
      { from: expect.any(String), to: core.entities[0]!.id, kind: 'follows' },
    ]);

    click('Cancel');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const next = await openSheetOfTab('Active', 'Debts (continued)');
    fireEvent.click(within(next).getByRole('button', { name: /Previous\s*Debts/ }));
    const previous = await screen.findByRole('dialog', { name: 'Debts' });
    expect(
      await within(previous).findByRole('button', { name: /Next\s*Debts \(continued\)/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { selected: true, hidden: true })).toHaveTextContent(
      'Completed',
    );
  });
});

async function openSheetOfTab(tabName: string, name: string) {
  tab(new RegExp(`^${tabName}`));
  return openSheet(name);
}

describe('sub-quests', () => {
  it('creates a sub-quest from the parent sheet and links both ways', async () => {
    const core = await renderQuests([quest('Debts', {}, 'parent')]);
    const sheet = await openSheet('Debts');

    fireEvent.click(await within(sheet).findByRole('button', { name: 'New sub-quest' }));
    await screen.findByRole('dialog', { name: 'New quest' });
    type(/^Name/, "Maren's brother");
    click('Save');

    await waitFor(() =>
      expect(commands.createSubQuest).toHaveBeenCalledWith(
        'parent',
        expect.objectContaining({ name: "Maren's brother" }),
      ),
    );
    const parentSheet = await openSheet('Debts');
    fireEvent.click(await within(parentSheet).findByRole('button', { name: /Maren's brother/ }));
    const child = await screen.findByRole('dialog', { name: "Maren's brother" });
    expect(
      await within(child).findByRole('button', { name: /Parent quest\s*Debts/ }),
    ).toBeInTheDocument();
    expect(core.questLinks).toEqual([
      { from: expect.any(String), to: 'parent', kind: 'sub_quest_of' },
    ]);
  });
});

describe('quest form', () => {
  it('saves a new active quest with edited objectives, reward and XP', async () => {
    await renderQuests();
    click('New quest');
    type(/^Name/, 'The Drowned Bell');
    await chooseOption(screen.getByLabelText('Category'), 'Side');
    type('Reward', ' A bell ');
    type('XP', '120');
    click('Add objective');
    click('Add objective');
    type('Objective 1', 'Dive');
    type('Objective 2', 'Drop me');
    click('Remove objective 2');
    click('Add objective');

    click('Save');

    await screen.findByRole('button', { name: 'The Drowned Bell' });
    const data = vi.mocked(commands.createEntity).mock.lastCall![0].data;
    expect(data).toEqual({
      type: 'quest',
      category: 'side',
      status: 'active',
      objectives: [{ id: expect.any(String), text: 'Dive', done: false }],
      reward: 'A bell',
      xp: 120,
    });
  });

  it('keeps status and ticked objectives when editing', async () => {
    await renderQuests([quest('Debts', { status: 'failed', objectives })]);
    tab(/^Failed/);

    click('Edit Debts');
    await screen.findByRole('dialog', { name: 'Edit quest' });
    type('Objective 2', 'Burn it all');
    click('Save');

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(vi.mocked(commands.updateEntity).mock.lastCall![1].data).toMatchObject({
      status: 'failed',
      objectives: [objectives[0], { id: 'o2', text: 'Burn it all', done: false }],
    });
  });

  it.each(['-1', 'abc', '1.5'])('blocks Save when XP is "%s"', async (xp) => {
    await renderQuests();
    click('New quest');
    type(/^Name/, 'Debts');

    type('XP', xp);

    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('saves empty XP as no XP', async () => {
    await renderQuests();
    click('New quest');
    type(/^Name/, 'Debts');
    click('Save');

    await screen.findByRole('button', { name: 'Debts' });

    expect(vi.mocked(commands.createEntity).mock.lastCall![0].data).toMatchObject({ xp: null });
  });
});

describe('chains view', () => {
  it('shows an empty state when there are no chains', async () => {
    await renderQuests([quest('Debts')]);

    click('Chains view');

    expect(screen.getByText(/No chains yet/)).toBeInTheDocument();
  });

  it('draws chains with sub-quests and opens a quest on click', async () => {
    await renderQuests(
      [
        quest('A Ledger of Ash', { status: 'completed' }, 'a'),
        quest('Debts', {}, 'b'),
        quest("Maren's brother", { category: 'companion' }, 'c'),
        quest('A Key in the Tide', { category: 'side', status: 'failed' }, 'd'),
      ],
      {
        questLinks: [
          { from: 'b', to: 'a', kind: 'follows' },
          { from: 'c', to: 'b', kind: 'sub_quest_of' },
        ],
      },
    );
    await screen.findByRole('tab', { name: /^Active/ });

    click('Chains view');

    const chains = await screen.findByRole('list', { name: 'Quest chains' });
    const chain = within(chains).getAllByRole('listitem')[0]!;
    expect(within(chain).getByRole('button', { name: /A Ledger of Ash/ })).toBeInTheDocument();
    expect(within(chain).getByRole('button', { name: /Debts/ })).toBeInTheDocument();
    const subs = within(chain).getByRole('list', { name: 'Sub-quests of Debts' });
    expect(within(subs).getByRole('button', { name: /Maren's brother/ })).toBeInTheDocument();
    expect(
      within(chains).queryByRole('button', { name: /Key in the Tide/ }),
    ).not.toBeInTheDocument();

    fireEvent.click(within(chain).getByRole('button', { name: /A Ledger of Ash/ }));

    expect(await screen.findByRole('dialog', { name: 'A Ledger of Ash' })).toBeInTheDocument();
  });
});
