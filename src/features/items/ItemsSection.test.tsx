import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type Rarity } from '../../bindings';
import { itemBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { chooseOption } from '../../test/chooseOption';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

type Seed = ReturnType<typeof itemBuilder>;

function item(name: string, data: Record<string, unknown> = {}): Seed {
  const base = itemBuilder({ name });
  return { ...base, data: { ...base.data, rarity: null, ...data } as Seed['data'] };
}

async function renderItems(entities: Seed[] = []) {
  const core = installFakeCore({ entities });
  await renderWithProviders('/campaign/items');
  await screen.findByRole('heading', { name: 'Items' });
  return core;
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const saveButton = () => screen.getByRole('button', { name: 'Save' });

async function openSheet(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
  const sheet = await screen.findByRole('dialog', { name });
  await within(sheet).findByText('Description');
  return sheet;
}

const rarityCases: [Rarity, string, string][] = [
  ['common', 'Common', '--rarity-common'],
  ['uncommon', 'Uncommon', '--rarity-uncommon'],
  ['rare', 'Rare', '--rarity-rare'],
  ['very_rare', 'Very rare', '--rarity-very-rare'],
  ['legendary', 'Legendary', '--rarity-legendary'],
  ['artifact', 'Artifact', '--rarity-artifact'],
];

describe('item rarity chip', () => {
  it.each(rarityCases)('shows %s as "%s" with its token dot', async (rarity, text, token) => {
    await renderItems([item('Tide key', { rarity })]);

    const chip = (await screen.findByText(text)).closest('span')!;

    expect(chip.querySelector('span')).toHaveAttribute('style', expect.stringContaining(token));
  });
});

describe('item sheet', () => {
  it('shows the stat boxes that have a value and hides the others', async () => {
    await renderItems([
      item('Tide key', { rarity: 'rare', value: 250, weight: 0.5, attack_bonus: 2 }),
    ]);

    const sheet = await openSheet('Tide key');

    for (const text of ['Value', '250 gp', 'Weight', '0.5', 'Attack bonus', '+2', 'Item']) {
      expect(within(sheet).getByText(text)).toBeInTheDocument();
    }
    for (const hidden of ['Attack', 'Range']) {
      expect(within(sheet).queryByText(hidden)).not.toBeInTheDocument();
    }
  });

  it('shows attack and range when set', async () => {
    await renderItems([item('Cutlass', { attack: '1d8+3 slashing', range: '5 ft' })]);

    const sheet = await openSheet('Cutlass');

    expect(within(sheet).getByText('1d8+3 slashing')).toBeInTheDocument();
    expect(within(sheet).getByText('5 ft')).toBeInTheDocument();
    expect(within(sheet).queryByText('Value')).not.toBeInTheDocument();
  });
});

describe('item form validation', () => {
  const invalid: [string | RegExp, string][] = [
    [/^Value/, '-1'],
    [/^Value/, 'abc'],
    ['Weight', '-0.5'],
    ['Attack bonus', 'two'],
    ['Attack bonus', '+1.5'],
  ];

  it.each(invalid)('blocks Save when %s is "%s"', async (field, text) => {
    await renderItems();
    click('New item');
    type(/^Name/, 'Tide key');

    type(field, text);

    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('accepts decimals and signed bonuses', async () => {
    await renderItems();
    click('New item');
    type(/^Name/, 'Tide key');
    type('Weight', '0.5');
    type('Attack bonus', '-1');

    expect(saveButton()).toBeEnabled();
  });
});

describe('item lifecycle', () => {
  it('creates, edits and duplicates an item keeping the typed data', async () => {
    const core = await renderItems();

    click('New item');
    type(/^Name/, 'Tide key');
    await chooseOption(screen.getByLabelText('Rarity'), 'Very rare');
    type(/^Value/, '250');
    type('Weight', '0.5');
    type('Attack', '1d4 piercing');
    type('Range', '5 ft');
    type('Attack bonus', '+2');
    click('Save');
    await screen.findByRole('button', { name: 'Tide key' });
    expect(vi.mocked(commands.createEntity).mock.lastCall![0].data).toEqual({
      type: 'item',
      rarity: 'very_rare',
      value: 250,
      weight: 0.5,
      attack: '1d4 piercing',
      range: '5 ft',
      attack_bonus: 2,
      in_party_chest: false,
    });

    click('Edit Tide key');
    await screen.findByRole('dialog', { name: 'Edit item' });
    expect(screen.getByLabelText('Attack bonus')).toHaveValue('+2');
    type(/^Value/, '300');
    type('Range', '');
    click('Save');
    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(vi.mocked(commands.updateEntity).mock.lastCall![1].data).toMatchObject({
      value: 300,
      range: null,
      rarity: 'very_rare',
    });

    click('Duplicate Tide key');
    await screen.findByRole('button', { name: 'Tide key (copy)' });
    expect(core.entities.find((e) => e.name === 'Tide key (copy)')?.data).toMatchObject({
      value: 300,
      weight: 0.5,
      attack_bonus: 2,
    });
  });

  it('asks before discarding unsaved changes', async () => {
    await renderItems([item('Tide key')]);
    click('Edit Tide key');
    await screen.findByRole('dialog', { name: 'Edit item' });

    type(/^Value/, '9');

    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });
});

describe('item card and table', () => {
  it('shows rarity and value/weight on the card, with dashes for missing numbers', async () => {
    await renderItems([item('Tide key', { rarity: 'rare', value: 120 })]);

    await screen.findByText('Rare');

    expect(screen.getByText('120 gp · —')).toBeInTheDocument();
  });

  it('lists rarity, value, weight and folder columns in the table', async () => {
    await renderItems([item('Tide key', { rarity: 'rare', value: 120, weight: 0.1 })]);
    await screen.findByText('Tide key');

    click('Table view');

    const table = screen.getByRole('table');
    for (const name of ['Name', 'Rarity', 'Value', 'Weight', 'Folder', 'Updated', 'Favorite']) {
      expect(within(table).getByRole('columnheader', { name })).toBeInTheDocument();
    }
    const row = within(table).getByRole('row', { name: /Tide key/ });
    expect(within(row).getByText('Rare')).toBeInTheDocument();
    expect(within(row).getByText('120 gp')).toBeInTheDocument();
    expect(within(row).getByText('0.1')).toBeInTheDocument();
  });

  it('shows a dash for an item without rarity in the table', async () => {
    await renderItems([item('Plain rock')]);
    await screen.findByText('Plain rock');

    click('Table view');

    expect(within(screen.getByRole('table')).getAllByText('—').length).toBeGreaterThan(0);
  });
});
