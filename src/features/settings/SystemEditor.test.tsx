import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { fieldBuilder, groupedSystemBuilder, systemBuilder } from '../../test/builders';
import { chooseOption, optionLabels } from '../../test/chooseOption';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ onDragDropEvent: () => Promise.resolve(() => {}) }),
}));

const system = systemBuilder();

async function renderEditor(edited = system) {
  const core = installFakeCore({ library: [edited] });
  const view = await renderWithProviders('/campaign/settings/systems/seventh-tide');
  await screen.findByRole('region', { name: 'System fields' });
  return { core, ...view };
}

// The key lives in the field details, so open them first.
const keyInputs = () => {
  for (const toggle of screen.getAllByRole('button', { name: /^Details for/ })) {
    if (toggle.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle);
  }
  return screen.getAllByLabelText('Key');
};
const keys = () => keyInputs().map((el) => (el as HTMLInputElement).value);
const saveButton = () => screen.getByRole('button', { name: 'Save' });
const setKey = (index: number, value: string) =>
  fireEvent.change(keyInputs()[index]!, { target: { value } });

describe('system editor validation', () => {
  it('starts valid and saves the edited system', async () => {
    await renderEditor(groupedSystemBuilder([{ id: 'traits', label: 'Traits' }], system.fields));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Seventh Tide 3e' } });
    await chooseOption(screen.getAllByLabelText('Group')[1]!, 'Traits');

    expect(saveButton()).toBeEnabled();
    fireEvent.click(saveButton());

    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    const saved = vi.mocked(commands.saveSystem).mock.calls[0]![0];
    expect(saved).toMatchObject({ id: 'seventh-tide', name: 'Seventh Tide 3e', formatVersion: 3 });
    expect(saved.fields).toEqual([
      { key: 'wounds', label: 'WOUNDS', type: 'number', role: 'hp', group: null },
      { key: 'panache', label: 'PANACHE', type: 'number', role: null, group: 'traits' },
      { key: 'wits', label: 'WITS', type: 'number', role: null, group: null },
    ]);
  });

  it.each([
    ['empty key', () => setKey(1, ''), 'Key is required.'],
    ['bad characters', () => setKey(1, 'bad key'), 'Use only letters, digits and _.'],
    ['duplicate key', () => setKey(1, 'wounds'), 'Key already used.'],
    [
      'two HP roles',
      () => chooseOption(screen.getAllByLabelText('Role')[1]!, 'HP (hit points)'),
      'Another field already has this role.',
    ],
  ])('blocks Save on %s', async (_name, edit, message) => {
    await renderEditor();

    await edit();

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(saveButton()).toBeDisabled();
  });

  it('blocks Save when every field is removed', async () => {
    await renderEditor();

    for (const name of ['WOUNDS', 'PANACHE', 'WITS']) {
      fireEvent.click(screen.getByRole('button', { name: `Remove field ${name}` }));
    }

    expect(screen.getByText('A system needs at least one field.')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it('adds an empty field that must be filled before saving', async () => {
    await renderEditor();

    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));

    expect(keys()).toHaveLength(4);
    expect(saveButton()).toBeDisabled();
    setKey(3, 'luck');
    expect(saveButton()).toBeEnabled();
  });

  it('shows the core error when saving fails', async () => {
    await renderEditor();
    vi.mocked(commands.saveSystem).mockRejectedValue({ kind: 'ReadOnlySystem' });

    fireEvent.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent("Built-in systems can't be changed");
  });
});

const stunned = { key: 'stunned', label: 'Stunned', color: 'rose' } as const;
const prone = { key: 'prone', label: 'Prone', color: 'teal' } as const;
const conditionKeys = () =>
  screen.getAllByLabelText('Condition key').map((el) => (el as HTMLInputElement).value);
const setConditionLabel = (index: number, value: string) =>
  fireEvent.change(screen.getAllByLabelText('Condition label')[index]!, { target: { value } });

describe('system editor conditions', () => {
  it('lists the conditions of the system', async () => {
    await renderEditor(systemBuilder({ conditions: [stunned, prone] }));

    expect(conditionKeys()).toEqual(['stunned', 'prone']);
  });

  it('saves added, recolored, reordered and removed conditions', async () => {
    await renderEditor(systemBuilder({ conditions: [stunned, prone] }));

    fireEvent.click(screen.getByRole('button', { name: 'Add condition' }));
    setConditionLabel(2, 'Out of Breath!');
    fireEvent.click(screen.getAllByLabelText('Violet')[2]!);
    fireEvent.click(screen.getByRole('button', { name: 'Move Out of Breath! up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove condition Stunned' }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    expect(vi.mocked(commands.saveSystem).mock.calls[0]![0].conditions).toEqual([
      { key: 'out_of_breath', label: 'Out of Breath!', color: 'violet' },
      prone,
    ]);
  });

  it('keeps the key of an existing condition when its label changes', async () => {
    await renderEditor(systemBuilder({ conditions: [stunned] }));

    setConditionLabel(0, 'Dazed');

    expect(conditionKeys()).toEqual(['stunned']);
  });

  it('stops following the label once the key is edited by hand', async () => {
    await renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Add condition' }));

    fireEvent.change(screen.getByLabelText('Condition key'), { target: { value: 'mine' } });
    setConditionLabel(0, 'Other');

    expect(conditionKeys()).toEqual(['mine']);
  });

  it.each([
    ['empty label', [{ ...stunned, label: ' ' }], 'Label is required.'],
    ['empty key', [{ ...stunned, key: '' }], 'Key is required.'],
    ['bad key', [{ ...stunned, key: 'Out Of' }], 'Use only lowercase letters, digits, - and _.'],
    ['duplicate key', [stunned, { ...prone, key: 'stunned' }], 'Key already used.'],
  ])('blocks Save on %s', async (_name, conditions, message) => {
    await renderEditor(systemBuilder({ conditions }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(saveButton()).toBeDisabled();
  });
});

describe('system editor fields', () => {
  it('reorders a field with the keyboard', async () => {
    await renderEditor();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const row = this.closest('tr');
      const top = row ? [...(row.parentElement?.children ?? [])].indexOf(row) * 40 : 0;
      return {
        left: 0,
        right: 600,
        top,
        bottom: top + 40,
        x: 0,
        y: top,
        width: 600,
        height: 40,
        toJSON: () => ({}),
      };
    });

    const grip = screen.getByRole('button', { name: 'Reorder WOUNDS' });
    grip.focus();
    fireEvent.keyDown(grip, { code: 'Space', key: ' ' });
    // dnd-kit announces the first collision once it has measured the rows.
    await waitFor(() => expect(document.body).toHaveTextContent(/moved over droppable area/));
    const first = /droppable area (field-\d+)/.exec(document.body.textContent ?? '')![1]!;
    fireEvent.keyDown(document, { code: 'ArrowDown', key: 'ArrowDown' });
    await waitFor(() =>
      expect(document.body.textContent).toMatch(new RegExp(`droppable area (?!${first}\\b)field-`)),
    );
    fireEvent.keyDown(document, { code: 'Space', key: ' ' });

    await waitFor(() => expect(keys()).toEqual(['panache', 'wounds', 'wits']));
    vi.restoreAllMocks();
  });

  it('offers the common licenses and a free-text Other', async () => {
    await renderEditor();
    const select = screen.getByLabelText('License');

    await chooseOption(select, 'Other…');
    fireEvent.change(screen.getByLabelText('License identifier'), {
      target: { value: 'LicenseRef-Mine' },
    });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(commands.saveSystem).toHaveBeenCalledWith(
        expect.objectContaining({ license: 'LicenseRef-Mine' }),
      ),
    );
  });

  it('shows an unknown license as Other', async () => {
    installFakeCore({
      library: [systemBuilder({ license: 'Custom-1', fields: [fieldBuilder('a')] })],
    });
    await renderWithProviders('/campaign/settings/systems/seventh-tide');

    expect(await screen.findByLabelText('License identifier')).toHaveValue('Custom-1');
  });
});

describe('unsaved changes guard', () => {
  it('asks before leaving with edits, and stays on Cancel', async () => {
    await renderEditor();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Changed' } });

    fireEvent.click(screen.getByRole('link', { name: /Back to game systems/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Name')).toHaveValue('Changed');
  });

  it('leaves after Discard', async () => {
    await renderEditor();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Changed' } });

    fireEvent.click(screen.getByRole('link', { name: /Back to game systems/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));

    expect(await screen.findByRole('heading', { name: 'Game systems' })).toBeInTheDocument();
  });

  it('leaves freely when nothing changed or after saving', async () => {
    await renderEditor();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Changed' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());

    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(screen.getByRole('link', { name: /Back to game systems/ }));

    expect(await screen.findByRole('heading', { name: 'Game systems' })).toBeInTheDocument();
  });
});

const structured = () =>
  groupedSystemBuilder(
    [
      { id: 'abilities', label: 'Abilities' },
      { id: 'saves', label: 'Saves' },
    ],
    [
      fieldBuilder('brawn', { label: 'Brawn', group: 'abilities', default: 10, min: 1, max: 30 }),
      fieldBuilder('cutlass', { label: 'Cutlass', type: 'dice' }),
    ],
  );

const disclosure = (name: string) => screen.getByRole('button', { name });

describe('system editor: group column', () => {
  it('offers No group and the groups in order, and shows the current one', async () => {
    await renderEditor(structured());

    const [first, second] = screen.getAllByLabelText('Group');

    expect(await optionLabels(first!)).toEqual(['No group', 'Abilities', 'Saves']);
    expect(first).toHaveTextContent('Abilities');
    expect(second).toHaveTextContent('No group');
  });

  it('saves the id of the chosen group', async () => {
    await renderEditor(structured());

    await chooseOption(screen.getAllByLabelText('Group')[1]!, 'Saves');
    fireEvent.click(saveButton());

    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    expect(vi.mocked(commands.saveSystem).mock.calls[0]![0].fields[1]).toMatchObject({
      group: 'saves',
    });
  });
});

describe('system editor: field details', () => {
  it('opens and closes the details row of a field', async () => {
    await renderEditor(structured());
    const toggle = disclosure('Details for Brawn');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Help text')).not.toBeInTheDocument();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const name of ['Default', 'Min', 'Max', 'Help text']) {
      expect(screen.getByLabelText(name)).toBeVisible();
    }
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Help text')).not.toBeInTheDocument();
  });

  it('shows the stored default, min and max', async () => {
    await renderEditor(structured());

    fireEvent.click(disclosure('Details for Brawn'));

    expect(screen.getByLabelText('Default')).toHaveValue('10');
    expect(screen.getByLabelText('Min')).toHaveValue('1');
    expect(screen.getByLabelText('Max')).toHaveValue('30');
  });

  it.each(['text', 'dice', 'bool'] as const)('offers no Min or Max on %s', async (type) => {
    await renderEditor(groupedSystemBuilder([], [fieldBuilder('x', { label: 'X', type })]));

    fireEvent.click(disclosure('Details for X'));

    expect(screen.getAllByText('Number types only')).toHaveLength(2);
    expect(screen.queryByLabelText('Min')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Max')).not.toBeInTheDocument();
  });

  it.each(['number', 'modifier'] as const)('offers Min and Max on %s', async (type) => {
    await renderEditor(groupedSystemBuilder([], [fieldBuilder('x', { label: 'X', type })]));

    fireEvent.click(disclosure('Details for X'));

    expect(screen.queryByText('Number types only')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Min')).toBeVisible();
    expect(screen.getByLabelText('Max')).toBeVisible();
  });

  it('clears min and max when the type changes to text', async () => {
    await renderEditor(structured());
    fireEvent.click(disclosure('Details for Brawn'));

    await chooseOption(screen.getAllByLabelText('Type')[0]!, 'Text');
    fireEvent.change(screen.getByLabelText('Default'), { target: { value: '' } });

    expect(saveButton()).toBeEnabled();
    fireEvent.click(saveButton());
    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    const [brawn] = vi.mocked(commands.saveSystem).mock.calls[0]![0].fields;
    expect(brawn!.min ?? undefined).toBeUndefined();
    expect(brawn!.max ?? undefined).toBeUndefined();
  });

  it.each(['text', 'dice'] as const)('saves a blank %s default as unset', async (type) => {
    await renderEditor(groupedSystemBuilder([], [fieldBuilder('x', { label: 'X', type })]));
    fireEvent.click(disclosure('Details for X'));

    fireEvent.change(screen.getByLabelText('Default'), { target: { value: '   ' } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    expect(
      vi.mocked(commands.saveSystem).mock.calls[0]![0].fields[0]!.default ?? undefined,
    ).toBeUndefined();
  });

  it('marks a collapsed row that has an error', async () => {
    await renderEditor(
      groupedSystemBuilder(
        [],
        [fieldBuilder('a', { label: 'A' }), fieldBuilder('b', { label: 'B' })],
      ),
    );

    setKey(1, 'a');
    fireEvent.click(disclosure('Details for B'));

    expect(disclosure('Details for B, has an error')).toHaveAttribute('aria-expanded', 'false');
    expect(disclosure('Details for A')).toBeInTheDocument();
  });

  it('shows a details error inline', async () => {
    await renderEditor(structured());
    fireEvent.click(disclosure('Details for Brawn'));

    fireEvent.change(screen.getByLabelText('Min'), { target: { value: '40' } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Min must not exceed max.');
    expect(saveButton()).toBeDisabled();
  });

  it('saves the groups and the new field keys', async () => {
    await renderEditor(structured());
    fireEvent.click(disclosure('Details for Brawn'));

    fireEvent.change(screen.getByLabelText('Default'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Min'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Max'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Help text'), { target: { value: 'Raw power.' } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    const saved = vi.mocked(commands.saveSystem).mock.calls[0]![0];
    expect(saved.groups).toEqual([
      { id: 'abilities', label: 'Abilities' },
      { id: 'saves', label: 'Saves' },
    ]);
    expect(saved.fields[0]).toMatchObject({
      key: 'brawn',
      group: 'abilities',
      default: 12,
      min: 3,
      max: 20,
      help: 'Raw power.',
    });
  });

  it('counts a change in the details as an unsaved edit', async () => {
    await renderEditor(structured());
    fireEvent.click(disclosure('Details for Brawn'));

    fireEvent.change(screen.getByLabelText('Help text'), { target: { value: 'Changed' } });
    fireEvent.click(screen.getByRole('link', { name: /Back to game systems/ }));

    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });
});

describe('system editor: field details accessibility', () => {
  it('offers no extra option for a group that has no id yet', async () => {
    await renderEditor(structured());

    fireEvent.click(screen.getByRole('button', { name: 'Add group' }));

    const [select] = screen.getAllByLabelText('Group');
    expect(await optionLabels(select!)).toEqual(['No group', 'Abilities', 'Saves']);
  });

  it.each([
    ['Default', 'abc', ['Default']],
    ['Min', 'x', ['Min', 'Max']],
    ['Min', '40', ['Min', 'Max']],
  ])('marks only the inputs at fault when %s is set to %s', async (changed, value, expected) => {
    await renderEditor(structured());
    fireEvent.click(disclosure('Details for Brawn'));

    fireEvent.change(screen.getByLabelText(changed), { target: { value } });

    const invalid = ['Default', 'Min', 'Max', 'Help text'].filter(
      (name) => screen.getByLabelText(name).getAttribute('aria-invalid') === 'true',
    );
    expect(invalid).toEqual(expected);
    const alert = await screen.findByRole('alert');
    for (const name of invalid) {
      expect(screen.getByLabelText(name)).toHaveAccessibleDescription(alert.textContent!);
    }
  });

  it('collapses the details of a field while it is dragged', async () => {
    await renderEditor(structured());
    fireEvent.click(disclosure('Details for Brawn'));
    expect(screen.getByLabelText('Help text')).toBeVisible();

    const grip = screen.getByRole('button', { name: 'Reorder Brawn' });
    grip.focus();
    fireEvent.keyDown(grip, { code: 'Space', key: ' ' });

    await waitFor(() => expect(screen.queryByLabelText('Help text')).not.toBeInTheDocument());
  });
});

const relic = { key: 'relic', label: 'Relic', color: 'violet' } as const;
const junk = { key: 'junk', label: 'Junk', color: 'teal' } as const;
const rarityKeys = () =>
  screen.getAllByLabelText('Rarity key').map((el) => (el as HTMLInputElement).value);
const setRarityLabel = (index: number, value: string) =>
  fireEvent.change(screen.getAllByLabelText('Rarity label')[index]!, { target: { value } });

describe('system editor rarities', () => {
  it('shows the section after Conditions, with its hint', async () => {
    await renderEditor(systemBuilder({ rarities: [relic, junk] }));

    const conditions = screen.getByRole('heading', { name: 'Conditions' });
    const rarities = screen.getByRole('heading', { name: 'Rarities' });
    expect(conditions.compareDocumentPosition(rarities)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(rarityKeys()).toEqual(['relic', 'junk']);
    expect(screen.getByText(/Items already using a removed rarity keep it\./)).toBeInTheDocument();
  });

  it('explains an empty list', async () => {
    await renderEditor(systemBuilder({ rarities: [] }));

    expect(
      screen.getByText('No rarities. Items in this system have no rarity choice.'),
    ).toBeInTheDocument();
  });

  it('adds a row with a key that follows the label and the amber color', async () => {
    await renderEditor(systemBuilder({ rarities: [] }));

    fireEvent.click(screen.getByRole('button', { name: 'Add rarity' }));
    setRarityLabel(0, 'Mythic Tier');

    expect(rarityKeys()).toEqual(['mythic_tier']);
    expect(screen.getByLabelText('Amber')).toBeChecked();
  });

  it('saves the rarities in the edited order', async () => {
    await renderEditor(systemBuilder({ rarities: [relic, junk] }));

    fireEvent.click(screen.getByRole('button', { name: 'Move Junk up' }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    expect(vi.mocked(commands.saveSystem).mock.calls[0]![0].rarities).toEqual([junk, relic]);
  });

  it('saves an emptied list as an empty list', async () => {
    await renderEditor(systemBuilder({ rarities: [relic] }));

    fireEvent.click(screen.getByRole('button', { name: 'Remove rarity Relic' }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    expect(vi.mocked(commands.saveSystem).mock.calls[0]![0].rarities).toEqual([]);
  });

  it.each([
    ['blank label', [{ ...relic, label: ' ' }], 'Label is required.'],
    ['empty key', [{ ...relic, key: '' }], 'Key is required.'],
    ['bad key', [{ ...relic, key: 'Very Rare' }], 'Use only lowercase letters, digits, - and _.'],
    ['duplicate key', [relic, { ...junk, key: 'relic' }], 'Key already used.'],
  ])('blocks Save on %s', async (_name, rarities, message) => {
    await renderEditor(systemBuilder({ rarities }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(saveButton()).toBeDisabled();
  });

  it('counts a change to the rarities alone as an unsaved edit', async () => {
    await renderEditor(systemBuilder({ rarities: [relic] }));

    setRarityLabel(0, 'Heirloom');
    fireEvent.click(screen.getByRole('link', { name: /Back to game systems/ }));

    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });
});

describe('system editor key and sections', () => {
  const addField = () => fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
  const setNewLabel = (value: string) =>
    fireEvent.change(screen.getAllByLabelText('Label').at(-1)!, { target: { value } });

  it('generates the key of a new field from its label, unique in the system', async () => {
    await renderEditor();

    addField();
    setNewLabel('Wounds');

    expect(keys().at(-1)).toBe('wounds_2');
    setNewLabel('Luck Points!');
    expect(keys().at(-1)).toBe('luck_points');
  });

  it('keeps a typed key when the label changes afterwards', async () => {
    await renderEditor();

    addField();
    setNewLabel('Luck');
    setKey(3, 'fortune');
    setNewLabel('Luck Points');

    expect(keys().at(-1)).toBe('fortune');
  });

  it('never changes the key of an existing field from its label', async () => {
    await renderEditor();

    fireEvent.change(screen.getAllByLabelText('Label')[0]!, { target: { value: 'Health' } });

    expect(keys()[0]).toBe('wounds');
  });

  it('keeps a secondary section closed until it has an error', async () => {
    await renderEditor(systemBuilder({ conditions: [{ ...stunned, key: '' }] }));

    expect(screen.getByRole('group', { name: 'Conditions' })).toHaveAttribute('open');
    expect(screen.getByRole('group', { name: 'Rarities' })).not.toHaveAttribute('open');
  });
});
