import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type GameSystem_Serialize, type StatValue } from '../../bindings';
import { itemBuilder, npcBuilder, spellBuilder } from '../../test/builders';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { dnd5eSystem, genericSystem } from '../../test/fixtures';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

async function renderNpcs(seed: Partial<FakeCore> = {}) {
  const core = installFakeCore(seed);
  const view = await renderWithProviders('/campaign/npcs');
  await screen.findByRole('heading', { name: 'NPCs' });
  return { core, ...view };
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const lastInput = () => vi.mocked(commands.updateEntity).mock.lastCall![1];
const lastCreated = () => vi.mocked(commands.createEntity).mock.lastCall![0];

async function openSheet(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
  return screen.findByRole('dialog', { name });
}

async function openForm(name: string) {
  click(`Edit ${name}`);
  return screen.findByRole('dialog', { name: 'Edit NPC' });
}

// dnd5eSystem in format v3: the ability fields point at a group id.
const dnd5eV3: GameSystem_Serialize = {
  ...dnd5eSystem,
  formatVersion: 3,
  groups: [{ id: 'abilities', label: 'Abilities' }],
  fields: dnd5eSystem.fields.map((f) => (f.group ? { ...f, group: 'abilities' } : f)),
};

const npcSeed = () =>
  npcBuilder(
    {},
    {
      stats: {
        hp_max: 58,
        ac: 15,
        init: 3,
        str: 12,
        speed: '30 ft',
        hit_dice: '9d8+18',
        legendary: true,
      },
    },
  );

interface SheetCase {
  system: GameSystem_Serialize;
  stats: Record<string, StatValue>;
  shown: string[];
  shownValues: string[];
  hidden: string[];
}

describe('npc sheet: stats come from the game system', () => {
  const sheetCases: SheetCase[] = [
    {
      system: dnd5eV3,
      stats: { hp_max: 58, ac: 15, init: 3, str: 12, speed: '30 ft', legendary: true, health: 9 },
      shown: ['HP max', 'Initiative', 'Abilities', 'STR', 'AC', 'Speed', 'Legendary', 'Yes'],
      shownValues: ['58', '+3', '12', '15', '30 ft'],
      hidden: ['Health', 'Pace'],
    },
    {
      system: genericSystem,
      stats: { health: 9, speed: 'fast', threat: -2, ac: 15 },
      shown: ['Health', 'Pace', 'Threat'],
      shownValues: ['9', 'fast', '-2'],
      hidden: ['HP max', 'Abilities', 'STR'],
    },
  ];

  it.each(sheetCases)(
    'renders the $system.name fields only',
    async ({ system, stats, shown, shownValues, hidden }) => {
      await renderNpcs({
        system,
        entities: [npcBuilder({}, { stats })],
      });

      const sheet = await openSheet('Sera Vantolle');

      await within(sheet).findByText(`Game system: ${system.name}`);
      for (const text of [...shown, ...shownValues]) {
        expect(within(sheet).getAllByText(text).length).toBeGreaterThan(0);
      }
      for (const text of hidden) expect(within(sheet).queryByText(text)).not.toBeInTheDocument();
    },
  );

  it('shows a bool as No when false', async () => {
    await renderNpcs({
      system: dnd5eSystem,
      entities: [npcBuilder({}, { stats: { legendary: false } })],
    });

    const sheet = await openSheet('Sera Vantolle');

    expect(await within(sheet).findByText('No')).toBeInTheDocument();
  });

  it('lists stats outside the system under a collapsed "Other fields"', async () => {
    await renderNpcs({
      system: genericSystem,
      entities: [npcBuilder({}, { stats: { health: 9, wounds: '0 / 3', bounty: 120 } })],
    });

    const sheet = await openSheet('Sera Vantolle');

    const summary = await within(sheet).findByText('Fields not in this game system (2)');
    expect(summary.closest('details')).not.toHaveAttribute('open');
    expect(within(sheet).getByText('120')).toBeInTheDocument();
  });

  it('shows extra boxes with the description', async () => {
    const box = { id: 'b1', title: 'Secret', text: 'Forged the writ.', color: 'magenta' as const };
    await renderNpcs({ entities: [npcBuilder({}, { extra_boxes: [box] })] });

    const sheet = await openSheet('Sera Vantolle');

    expect(await within(sheet).findByRole('heading', { name: 'Secret' })).toBeInTheDocument();
    expect(within(sheet).getByText('Forged the writ.')).toBeInTheDocument();
  });
});

describe('npc sheet: linked lists', () => {
  it('splits links into attacks, spells and gear, with the free text', async () => {
    const cutlass = spellBuilder('weapon', { name: 'Boarding cutlass' });
    const light = spellBuilder('spell', { name: 'Light' });
    const key = itemBuilder({ name: 'Tide key' });
    const npc = npcBuilder(
      {
        links: [
          { toId: cutlass.id, kind: 'has_spell', sort: 0 },
          { toId: light.id, kind: 'has_spell', sort: 1 },
          { toId: key.id, kind: 'has_item', sort: 2 },
        ],
      },
      { notes_gear: "Captain's spyglass\nForged writ" },
    );
    await renderNpcs({ entities: [npc, cutlass, light, key] });

    const sheet = await openSheet('Sera Vantolle');

    const attacks = await within(sheet).findByRole('region', { name: 'Attacks' });
    expect(
      await within(attacks).findByRole('link', { name: 'Boarding cutlass' }),
    ).toBeInTheDocument();
    expect(within(attacks).queryByText('Light')).not.toBeInTheDocument();
    const spells = within(sheet).getByRole('region', { name: 'Spells' });
    expect(within(spells).getByRole('link', { name: 'Light' })).toBeInTheDocument();
    const gear = within(sheet).getByRole('region', { name: 'Gear' });
    expect(within(gear).getByRole('link', { name: 'Tide key' })).toBeInTheDocument();
    expect(within(gear).getByText("Captain's spyglass")).toBeInTheDocument();
    expect(within(gear).getByText('Forged writ')).toBeInTheDocument();
  });

  it('opens the linked entity section when a chip is clicked', async () => {
    const key = itemBuilder({ name: 'Tide key' });
    const npc = npcBuilder({ links: [{ toId: key.id, kind: 'has_item', sort: 0 }] });
    const { router } = await renderNpcs({ entities: [npc, key] });

    const sheet = await openSheet('Sera Vantolle');
    fireEvent.click(await within(sheet).findByRole('link', { name: 'Tide key' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign/items'));
  });
});

describe('npc cards and table', () => {
  const cases: {
    name: string;
    system: GameSystem_Serialize;
    stats: Record<string, StatValue>;
    meta: string;
  }[] = [
    {
      name: 'HP and Initiative from the role fields',
      system: dnd5eSystem,
      stats: { hp_max: 58, init: 3, ac: 15 },
      meta: 'HP 58 · Initiative +3',
    },
    {
      name: 'only the role fields that have a value',
      system: dnd5eSystem,
      stats: { hp_max: 7 },
      meta: 'HP 7',
    },
    {
      name: 'the first two filled fields without roles',
      system: {
        ...genericSystem,
        fields: genericSystem.fields.map((f) => ({ ...f, role: undefined })),
      },
      stats: { speed: 'fast', threat: 2, health: 9 },
      meta: 'Health 9 · Pace fast',
    },
  ];

  it.each(cases)('card shows $name', async ({ system, stats, meta }) => {
    await renderNpcs({ system, entities: [npcBuilder({}, { stats })] });

    expect(await screen.findByText(meta)).toBeInTheDocument();
  });

  it('table has HP and Initiative columns', async () => {
    await renderNpcs({ system: dnd5eSystem, entities: [npcSeed()] });
    await screen.findByText('HP 58 · Initiative +3');

    click('Table view');

    const table = screen.getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers.slice(0, 5)).toEqual(['Name', 'HP', 'Initiative', 'Folder', 'Updated']);
    const row = within(table).getByRole('row', { name: /Sera Vantolle/ });
    expect(within(row).getByText('58')).toBeInTheDocument();
    expect(within(row).getByText('+3')).toBeInTheDocument();
  });
});

describe('npc form: stats', () => {
  it.each([
    ['AC', '12.5', 'Enter a whole number.'],
    ['Initiative', 'two', 'Enter a whole number, like +2 or -1.'],
    ['Hit dice', '2d', 'Use dice notation like 2d6+3.'],
  ])('rejects %s = %j and blocks Save', async (field, value, message) => {
    await renderNpcs({ system: dnd5eSystem, entities: [npcSeed()] });
    await openForm('Sera Vantolle');

    type(new RegExp(`^${field}`), value);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('saves typed stats: numbers, signed modifiers, dice, text and bools', async () => {
    await renderNpcs({ system: dnd5eSystem, entities: [npcSeed()] });
    await openForm('Sera Vantolle');

    type(/^AC/, '17');
    type(/^Initiative/, '-1');
    type(/^Hit dice/, '2d6+3');
    type(/^Speed/, '40 ft');
    fireEvent.click(screen.getByLabelText('Legendary'));
    click('Save');

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(lastInput().data).toMatchObject({
      type: 'npc',
      stats: { hp_max: 58, ac: 17, init: -1, hit_dice: '2d6+3', speed: '40 ft', legendary: false },
    });
  });

  it('keeps other fields untouched on save, and drops one when removed', async () => {
    const npc = npcBuilder({}, { stats: { health: 9, wounds: '0 / 3', bounty: 120 } });
    await renderNpcs({ system: genericSystem, entities: [npc] });
    const form = await openForm('Sera Vantolle');
    expect(within(form).getByText('Fields not in this game system (2)')).toBeInTheDocument();

    click('Save');
    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalledTimes(1));
    expect(lastInput().data).toMatchObject({ stats: { health: 9, wounds: '0 / 3', bounty: 120 } });

    click('Edit Sera Vantolle');
    await screen.findByRole('dialog', { name: 'Edit NPC' });
    click('Remove bounty');
    click('Save');
    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalledTimes(2));
    expect(lastInput().data).toMatchObject({ stats: { health: 9, wounds: '0 / 3' } });
    expect(lastInput().data).not.toHaveProperty('stats.bounty');
  });

  it('goes to the game systems settings from the form', async () => {
    const { router } = await renderNpcs({ system: dnd5eSystem, entities: [npcSeed()] });
    await openForm('Sera Vantolle');

    expect(screen.getByText('Game system: D&D 5e')).toBeInTheDocument();
    click('Change game system in Settings');

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign/settings/systems'));
  });
});

describe('npc form: extra boxes', () => {
  const rect = (top: number) =>
    ({
      left: 0,
      right: 300,
      top,
      bottom: top + 100,
      x: 0,
      y: top,
      width: 300,
      height: 100,
      toJSON: () => ({}),
    }) as DOMRect;

  afterEach(() => vi.restoreAllMocks());

  it('adds a box, picks its color and saves it', async () => {
    await renderNpcs({ entities: [npcBuilder()] });
    await openForm('Sera Vantolle');

    click('Add box');
    type('Box title', 'Secret');
    type('Box text', 'Forged the writ.');
    fireEvent.click(screen.getByLabelText('Magenta'));
    click('Save');

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(lastInput().data).toMatchObject({
      extra_boxes: [{ title: 'Secret', text: 'Forged the writ.', color: 'magenta' }],
    });
  });

  it('removes a box', async () => {
    const box = { id: 'b1', title: 'Wants', text: 'Peace.', color: 'teal' as const };
    await renderNpcs({ entities: [npcBuilder({}, { extra_boxes: [box] })] });
    await openForm('Sera Vantolle');

    click('Remove box Wants');
    click('Save');

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(lastInput().data).toMatchObject({ extra_boxes: [] });
  });

  it('reorders boxes with the keyboard', async () => {
    const boxes = ['First', 'Second'].map((title) => ({
      id: title,
      title,
      text: '',
      color: 'blue' as const,
    }));
    await renderNpcs({ entities: [npcBuilder({}, { extra_boxes: boxes })] });
    await openForm('Sera Vantolle');
    // jsdom has no layout: stack the boxes vertically.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      if (this.getAttribute('role') !== 'group') return rect(0);
      return rect([...(this.parentElement?.children ?? [])].indexOf(this) * 120);
    });

    const grip = screen.getByRole('button', { name: 'Reorder box First' });
    grip.focus();
    fireEvent.keyDown(grip, { code: 'Space', key: ' ' });
    await waitFor(() =>
      expect(document.body).toHaveTextContent(/Draggable item First was moved over/),
    );
    fireEvent.keyDown(document, { code: 'ArrowDown', key: 'ArrowDown' });
    await waitFor(() => expect(document.body).toHaveTextContent(/over droppable area Second/));
    fireEvent.keyDown(document, { code: 'Space', key: ' ' });
    click('Save');

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(lastInput().data).toMatchObject({
      extra_boxes: [{ title: 'Second' }, { title: 'First' }],
    });
  });
});

describe('npc form: linked lists', () => {
  const targets = () => ({
    cutlass: spellBuilder('weapon', { name: 'Boarding cutlass' }),
    light: spellBuilder('spell', { name: 'Light' }),
    key: itemBuilder({ name: 'Tide key' }),
    rope: itemBuilder({ name: 'Rope' }),
  });

  it('links a weapon under Attacks, a spell under Spells and an item under Gear', async () => {
    const { cutlass, light, key, rope } = targets();
    await renderNpcs({ entities: [npcBuilder(), cutlass, light, key, rope] });
    await openForm('Sera Vantolle');

    click('Link a weapon');
    // Only weapons are offered as attacks, and search narrows the list.
    expect(screen.queryByRole('button', { name: 'Light' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Boarding cutlass' }));
    click('Link a spell');
    fireEvent.click(await screen.findByRole('button', { name: 'Light' }));
    click('Link an item');
    type('Search by name', 'tide');
    expect(screen.queryByRole('button', { name: 'Rope' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tide key' }));
    click('Save');

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(lastInput().links).toEqual([
      { toId: cutlass.id, kind: 'has_spell', sort: 0 },
      { toId: light.id, kind: 'has_spell', sort: 1 },
      { toId: key.id, kind: 'has_item', sort: 2 },
    ]);
  });

  it('unlinks an entry and saves the free text of each list', async () => {
    const { cutlass } = targets();
    const npc = npcBuilder({ links: [{ toId: cutlass.id, kind: 'has_spell', sort: 0 }] });
    await renderNpcs({ entities: [npc, cutlass] });
    await openForm('Sera Vantolle');

    click('Unlink Boarding cutlass');
    type('Write an attack as free text', 'Dagger +4');
    type('Write a spell as free text', 'Light, at will');
    type('Write a gear entry as free text', 'Rope, 50 ft');
    click('Save');

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(lastInput().links).toEqual([]);
    expect(lastInput().data).toMatchObject({
      notes_attacks: 'Dagger +4',
      notes_spells: 'Light, at will',
      notes_gear: 'Rope, 50 ft',
    });
  });
});

describe('npc lifecycle', () => {
  it('creates an NPC with a link, edits it, and duplicates it with its links', async () => {
    const key = itemBuilder({ name: 'Tide key' });
    const core = (await renderNpcs({ system: dnd5eSystem, entities: [key] })).core;

    click('New NPC');
    type(/^Name/, 'Maelis Thorne');
    type(/^AC/, '14');
    click('Link an item');
    fireEvent.click(await screen.findByRole('button', { name: 'Tide key' }));
    click('Save');
    await screen.findByRole('button', { name: 'Maelis Thorne' });
    expect(lastCreated()).toMatchObject({
      type: 'npc',
      data: { type: 'npc', stats: { ac: 14 } },
      links: [{ toId: key.id, kind: 'has_item', sort: 0 }],
    });

    await openForm('Maelis Thorne');
    expect(screen.getByLabelText(/^AC/)).toHaveValue('14');
    expect(screen.getByRole('button', { name: 'Unlink Tide key' })).toBeInTheDocument();
    type(/^AC/, '16');
    click('Save');
    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(lastInput().links).toHaveLength(1);

    click('Duplicate Maelis Thorne');
    await screen.findByRole('button', { name: 'Maelis Thorne (copy)' });
    const copy = core.entities.find((e) => e.name === 'Maelis Thorne (copy)');
    expect(copy?.links).toEqual([{ toId: key.id, kind: 'has_item', sort: 0 }]);
  });

  it('asks before discarding unsaved NPC changes', async () => {
    await renderNpcs({ system: dnd5eSystem, entities: [npcSeed()] });
    await openForm('Sera Vantolle');

    type(/^AC/, '99');

    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });
});
