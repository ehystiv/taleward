import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { fieldBuilder, systemBuilder } from '../../test/builders';
import { chooseOption } from '../../test/chooseOption';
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

const keys = () => screen.getAllByLabelText('Key').map((el) => (el as HTMLInputElement).value);
const saveButton = () => screen.getByRole('button', { name: 'Save' });
const setKey = (index: number, value: string) =>
  fireEvent.change(screen.getAllByLabelText('Key')[index]!, { target: { value } });

describe('system editor validation', () => {
  it('starts valid and saves the edited system', async () => {
    await renderEditor();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Seventh Tide 3e' } });
    fireEvent.change(screen.getAllByLabelText('Group')[1]!, { target: { value: 'Traits' } });

    expect(saveButton()).toBeEnabled();
    fireEvent.click(saveButton());

    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    const saved = vi.mocked(commands.saveSystem).mock.calls[0]![0];
    expect(saved).toMatchObject({ id: 'seventh-tide', name: 'Seventh Tide 3e', formatVersion: 2 });
    expect(saved.fields).toEqual([
      { key: 'wounds', label: 'WOUNDS', type: 'number', role: 'hp', group: null },
      { key: 'panache', label: 'PANACHE', type: 'number', role: null, group: 'Traits' },
      { key: 'wits', label: 'WITS', type: 'number', role: null, group: null },
    ]);
  });

  it.each([
    ['empty key', () => setKey(1, ''), 'Key is required.'],
    ['bad characters', () => setKey(1, 'bad key'), 'Use only letters, digits and _.'],
    ['duplicate key', () => setKey(1, 'wounds'), 'Key already used.'],
    [
      'two HP roles',
      () => chooseOption(screen.getAllByLabelText('Role')[1]!, 'HP'),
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
    expect(screen.getByText(/2 conditions/)).toBeInTheDocument();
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
