import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type SpellKind } from '../../bindings';
import { spellBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { chooseOption } from '../../test/chooseOption';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

type Seed = ReturnType<typeof spellBuilder>;

function spell(kind: SpellKind, name: string, data: Record<string, unknown> = {}): Seed {
  const base = spellBuilder(kind, { name });
  return { ...base, data: { ...base.data, ...data } as Seed['data'] };
}

async function renderSpells(entities: Seed[] = []) {
  const core = installFakeCore({ entities });
  await renderWithProviders('/campaign/spells');
  await screen.findByRole('heading', { name: 'Weapons & Spells' });
  return core;
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function openSheet(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
  const sheet = await screen.findByRole('dialog', { name });
  await within(sheet).findByText('Effect');
  return sheet;
}

describe('spell sheet', () => {
  const kinds: [SpellKind, string][] = [
    ['weapon', 'Weapon'],
    ['spell', 'Spell'],
    ['ability', 'Ability'],
  ];

  it.each(kinds)('shows the %s kind chip', async (kind, text) => {
    await renderSpells([spell(kind, 'Undertow')]);

    const sheet = await openSheet('Undertow');

    expect(within(sheet).getByText(text)).toBeInTheDocument();
  });

  it('shows concentration, stat boxes and higher levels when present', async () => {
    await renderSpells([
      spell('spell', 'Undertow', {
        range: '60 ft',
        damage: '2d8 cold',
        concentration: true,
        higher_levels: 'Damage rises by 1d8 per slot level.',
      }),
    ]);

    const sheet = await openSheet('Undertow');

    for (const text of ['Concentration', 'Range', '60 ft', 'Damage', '2d8 cold', 'Effect']) {
      expect(within(sheet).getByText(text)).toBeInTheDocument();
    }
    expect(within(sheet).getByRole('region', { name: 'At higher levels' })).toHaveTextContent(
      'Damage rises by 1d8 per slot level.',
    );
    for (const hidden of ['Area', 'Duration']) {
      expect(within(sheet).queryByText(hidden)).not.toBeInTheDocument();
    }
  });

  it('omits concentration, stat boxes and higher levels when empty', async () => {
    await renderSpells([spell('weapon', 'Cutlass')]);

    const sheet = await openSheet('Cutlass');

    for (const hidden of ['Concentration', 'Range', 'Area', 'Duration', 'Damage']) {
      expect(within(sheet).queryByText(hidden)).not.toBeInTheDocument();
    }
    expect(within(sheet).queryByRole('region', { name: 'At higher levels' })).toBeNull();
  });
});

describe('spell lifecycle', () => {
  it('creates, edits and duplicates an entry keeping the typed data', async () => {
    const core = await renderSpells();

    click('New weapon or spell');
    type(/^Name/, 'Undertow');
    await chooseOption(screen.getByLabelText('Kind'), 'Spell');
    type('Range', '60 ft');
    type('Area', '20 ft');
    type('Duration', '1 minute');
    type('Damage', '2d8 cold');
    fireEvent.click(screen.getByLabelText('Concentration'));
    type('At higher levels', '+1d8 per level');
    click('Save');
    await screen.findByRole('button', { name: 'Undertow' });
    expect(vi.mocked(commands.createEntity).mock.lastCall![0].data).toEqual({
      type: 'spell',
      spell_kind: 'spell',
      range: '60 ft',
      area: '20 ft',
      duration: '1 minute',
      damage: '2d8 cold',
      concentration: true,
      higher_levels: '+1d8 per level',
    });

    click('Edit Undertow');
    await screen.findByRole('dialog', { name: 'Edit weapon or spell' });
    expect(screen.getByLabelText('Concentration')).toBeChecked();
    await chooseOption(screen.getByLabelText('Kind'), 'Ability');
    type('Damage', '');
    click('Save');
    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(vi.mocked(commands.updateEntity).mock.lastCall![1].data).toMatchObject({
      spell_kind: 'ability',
      damage: null,
      range: '60 ft',
    });

    click('Duplicate Undertow');
    await screen.findByRole('button', { name: 'Undertow (copy)' });
    expect(core.entities.find((e) => e.name === 'Undertow (copy)')?.data).toMatchObject({
      spell_kind: 'ability',
      concentration: true,
    });
  });
});

describe('spell card and table', () => {
  it('shows the kind and damage on the card', async () => {
    await renderSpells([spell('weapon', 'Cutlass', { damage: '1d8 slashing' })]);

    await screen.findByText('1d8 slashing');

    expect(screen.getByText('Weapon')).toBeInTheDocument();
  });

  it('lists kind, damage, range and concentration in the table', async () => {
    await renderSpells([
      spell('spell', 'Undertow', { damage: '2d8 cold', range: '60 ft', concentration: true }),
      spell('weapon', 'Cutlass'),
    ]);
    await screen.findByText('Undertow');

    click('Table view');

    const table = screen.getByRole('table');
    for (const name of ['Name', 'Kind', 'Damage', 'Range', 'Concentration', 'Folder', 'Updated']) {
      expect(within(table).getByRole('columnheader', { name })).toBeInTheDocument();
    }
    const row = within(table).getByRole('row', { name: /Undertow/ });
    for (const text of ['Spell', '2d8 cold', '60 ft', 'Yes']) {
      expect(within(row).getByText(text)).toBeInTheDocument();
    }
  });
});
