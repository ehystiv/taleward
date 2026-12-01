import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { fieldBuilder, groupedSystemBuilder, npcBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

// Saves come before Abilities, and the ungrouped field comes first in the field list.
const system = groupedSystemBuilder(
  [
    { id: 'saves', label: 'Saves' },
    { id: 'abilities', label: 'Abilities' },
  ],
  [
    fieldBuilder('dmg', { label: 'Cutlass damage', type: 'dice', default: '2d6+3' }),
    fieldBuilder('brawn', {
      label: 'Brawn',
      group: 'abilities',
      default: 10,
      min: 1,
      max: 30,
      help: 'Raw physical power.',
    }),
    fieldBuilder('finesse', { label: 'Finesse', group: 'abilities' }),
    fieldBuilder('save_dex', { label: 'Save DEX', type: 'modifier', group: 'saves', default: 2 }),
    fieldBuilder('languages', { label: 'Languages', type: 'text' }),
  ],
);

async function renderNpcs(entities = [npcBuilder({}, { stats: { brawn: 18 } })]) {
  installFakeCore({ system, entities });
  await renderWithProviders('/campaign/npcs');
  await screen.findByRole('heading', { name: 'NPCs' });
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function openForm() {
  click('Edit Sera Vantolle');
  return screen.findByRole('dialog', { name: 'Edit NPC' });
}

async function openSheet() {
  fireEvent.click(await screen.findByRole('button', { name: 'Sera Vantolle' }));
  return screen.findByRole('dialog', { name: 'Sera Vantolle' });
}

const before = (a: HTMLElement, b: HTMLElement) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('npc form: field structure', () => {
  it('shows one fieldset per group in the system order, ungrouped fields last', async () => {
    await renderNpcs();
    const form = await openForm();

    const legends = within(form)
      .getAllByRole('group')
      .map((g) => g.querySelector('legend')?.textContent)
      .filter((text) => ['Saves', 'Abilities', 'Other stats'].includes(text ?? ''));

    expect(legends).toEqual(['Saves', 'Abilities', 'Other stats']);
  });

  it.each([
    ['Brawn', 'number · 1–30'],
    ['Finesse', 'number'],
  ])('shows the type and range next to %s', async (name, hint) => {
    await renderNpcs();
    await openForm();

    expect(
      screen.getByText(hint, { selector: `label[for="stat-${name.toLowerCase()}"] span` }),
    ).toBeInTheDocument();
  });

  it.each([
    ['at least', { min: 1 }, 'number · ≥ 1'],
    ['at most', { max: 30 }, 'number · ≤ 30'],
  ])('shows a one-sided range as %s', async (_name, bounds, hint) => {
    installFakeCore({
      system: groupedSystemBuilder([], [fieldBuilder('x', { label: 'X', ...bounds })]),
      entities: [npcBuilder()],
    });
    await renderWithProviders('/campaign/npcs');
    await screen.findByRole('heading', { name: 'NPCs' });
    await openForm();

    expect(screen.getByText(hint)).toBeInTheDocument();
  });

  it.each([
    ['too high', '31'],
    ['too low', '0'],
  ])('rejects a value that is %s and blocks Save', async (_name, value) => {
    await renderNpcs();
    await openForm();

    type(/^Brawn/, value);

    expect(await screen.findByText('Enter a value between 1 and 30.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it.each(['1', '30'])('accepts %s, the edge of the range', async (value) => {
    await renderNpcs();
    await openForm();

    type(/^Brawn/, value);

    expect(screen.queryByText('Enter a value between 1 and 30.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('shows the help text from an info button, only on fields that have one', async () => {
    await renderNpcs();
    await openForm();

    expect(screen.queryByRole('button', { name: 'About Finesse' })).not.toBeInTheDocument();
    fireEvent.focus(screen.getByRole('button', { name: 'About Brawn' }));

    expect(await screen.findByRole('tooltip')).toHaveTextContent('Raw physical power.');
  });
});

describe('npc form: defaults', () => {
  it('explains the prefilled values on a new NPC only', async () => {
    await renderNpcs();

    click('New NPC');
    expect(screen.getByText(/^Starting values come from the defaults of/)).toBeInTheDocument();
    click('Cancel');
    await openForm();

    expect(
      screen.queryByText(/^Starting values come from the defaults of/),
    ).not.toBeInTheDocument();
  });

  it('prefills the defaults of a new NPC and saves them', async () => {
    await renderNpcs([]);

    click('New NPC');

    expect(screen.getByLabelText(/^Brawn/)).toHaveValue('10');
    expect(screen.getByLabelText(/^Save DEX/)).toHaveValue('+2');
    expect(screen.getByLabelText(/^Cutlass damage/)).toHaveValue('2d6+3');
    expect(screen.getByLabelText(/^Finesse/)).toHaveValue('');
    expect(screen.getByLabelText(/^Languages/)).toHaveValue('');

    type(/^Name/, 'Maelis Thorne');
    click('Save');
    await waitFor(() => expect(commands.createEntity).toHaveBeenCalled());
    expect(vi.mocked(commands.createEntity).mock.lastCall![0].data).toMatchObject({
      stats: { brawn: 10, save_dex: 2, dmg: '2d6+3' },
    });
  });

  it('does not prefill an existing NPC', async () => {
    await renderNpcs([npcBuilder({}, { stats: { brawn: 18 } })]);
    await openForm();

    expect(screen.getByLabelText(/^Brawn/)).toHaveValue('18');
    expect(screen.getByLabelText(/^Save DEX/)).toHaveValue('');
    expect(screen.getByLabelText(/^Cutlass damage/)).toHaveValue('');
  });
});

describe('npc sheet: field structure', () => {
  const stats = { dmg: '2d6+3', brawn: 18, finesse: 14, save_dex: 4, languages: 'Common' };

  it('shows the groups in the system order, ungrouped fields last under Other', async () => {
    await renderNpcs([npcBuilder({}, { stats })]);
    const sheet = await openSheet();

    const saves = await within(sheet).findByText('Saves');
    const abilities = within(sheet).getByText('Abilities');
    const other = within(sheet).getByText('Other');

    expect(before(saves, abilities)).toBe(true);
    expect(before(abilities, other)).toBe(true);
  });

  it('titles the groups and Other with headings', async () => {
    await renderNpcs([npcBuilder({}, { stats })]);
    const sheet = await openSheet();

    await within(sheet).findByText('Saves');

    expect(
      within(sheet)
        .getAllByRole('heading', { level: 4 })
        .map((h) => h.textContent),
    ).toEqual(expect.arrayContaining(['Saves', 'Abilities', 'Other']));
  });

  it('shows no Other label when every field is grouped', async () => {
    await renderNpcs([npcBuilder({}, { stats: { brawn: 18, save_dex: 4 } })]);
    const sheet = await openSheet();

    await within(sheet).findByText('Abilities');

    expect(within(sheet).queryByText('Other')).not.toBeInTheDocument();
  });

  it('shows no Other label when ungrouped fields are the only section with values', async () => {
    await renderNpcs([npcBuilder({}, { stats: { languages: 'Common' } })]);
    const sheet = await openSheet();

    await within(sheet).findByText('Common');

    expect(within(sheet).queryByText('Other')).not.toBeInTheDocument();
  });

  it('does not show the help text', async () => {
    await renderNpcs([npcBuilder({}, { stats })]);
    const sheet = await openSheet();

    await within(sheet).findByText('Abilities');

    expect(within(sheet).queryByText('Raw physical power.')).not.toBeInTheDocument();
  });
});
