import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type FormulaProblem } from '../../bindings';
import { computedField, fieldBuilder, groupedSystemBuilder } from '../../test/builders';
import { installFakeCore, type PreviewStats } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';
import { chooseOption } from '../../test/chooseOption';

vi.mock('../../bindings');
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ onDragDropEvent: () => Promise.resolve(() => {}) }),
}));

const modifier = () =>
  groupedSystemBuilder(
    [],
    [
      fieldBuilder('brawn', { label: 'Brawn', default: 14 }),
      computedField('bonus', 'floor((brawn - 10) / 2)', { label: 'Bonus', type: 'modifier' }),
    ],
  );

/** A fake engine: a formula spelled `bad` has the given problem, any other one computes 7. */
const failingWith =
  (problem: FormulaProblem): PreviewStats =>
  (fields, values) => ({
    values: {
      ...values,
      ...Object.fromEntries(fields.filter((f) => f.formula).map((f) => [f.key, 7])),
    },
    problems: Object.fromEntries(
      fields.filter((f) => f.formula === 'bad').map((f) => [f.key, problem]),
    ),
  });

async function renderEditor(system = modifier(), previewStats?: PreviewStats) {
  installFakeCore({ library: [system], ...(previewStats && { previewStats }) });
  await renderWithProviders(`/campaign/settings/systems/${system.id}`);
  await screen.findByRole('region', { name: 'System fields' });
}

const details = (name: string) => screen.getByRole('button', { name });
const saveButton = () => screen.getByRole('button', { name: 'Save' });
const setFormula = (value: string) =>
  fireEvent.change(screen.getByLabelText('Formula'), { target: { value } });

describe('system editor: formula input', () => {
  it.each(['number', 'modifier'] as const)('offers a Formula input on %s', async (type) => {
    await renderEditor(groupedSystemBuilder([], [fieldBuilder('x', { label: 'X', type })]));

    fireEvent.click(details('Details for X'));

    expect(screen.getByLabelText('Formula')).toBeVisible();
  });

  it.each(['text', 'dice', 'bool'] as const)('offers no Formula input on %s', async (type) => {
    await renderEditor(groupedSystemBuilder([], [fieldBuilder('x', { label: 'X', type })]));

    fireEvent.click(details('Details for X'));

    expect(screen.queryByLabelText('Formula')).not.toBeInTheDocument();
  });

  it('shows the stored formula', async () => {
    await renderEditor();

    fireEvent.click(details('Details for Bonus'));

    expect(screen.getByLabelText('Formula')).toHaveValue('floor((brawn - 10) / 2)');
  });

  it.each(['Default', 'Min', 'Max'])('disables %s while a formula is set', async (name) => {
    await renderEditor();
    fireEvent.click(details('Details for Brawn'));
    expect(screen.getByLabelText(name)).toBeEnabled();

    setFormula('1 + 1');

    expect(screen.getByLabelText(name)).toBeDisabled();
    expect(screen.getByText('Computed fields have no default or range')).toBeInTheDocument();
  });

  it('enables Default, Min and Max again when the formula is cleared', async () => {
    await renderEditor();
    fireEvent.click(details('Details for Bonus'));

    setFormula('');

    for (const name of ['Default', 'Min', 'Max']) {
      expect(screen.getByLabelText(name)).toBeEnabled();
    }
  });

  it('clears default, min and max when a formula is typed, so Save is not blocked', async () => {
    await renderEditor(
      groupedSystemBuilder([], [fieldBuilder('x', { label: 'X', default: 4, min: 1, max: 9 })]),
    );
    fireEvent.click(details('Details for X'));

    setFormula('1 + 1');

    for (const name of ['Default', 'Min', 'Max'])
      expect(screen.getByLabelText(name)).toHaveValue('');
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());
    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    expect(vi.mocked(commands.saveSystem).mock.calls[0]![0].fields[0]).toMatchObject({
      formula: '1 + 1',
      default: undefined,
      min: undefined,
      max: undefined,
    });
  });

  it('explains the disabled inputs through the hint', async () => {
    await renderEditor();
    fireEvent.click(details('Details for Bonus'));

    const hint = screen.getByText('Computed fields have no default or range');

    for (const name of ['Default', 'Min', 'Max']) {
      expect(screen.getByLabelText(name).getAttribute('aria-describedby')).toContain(hint.id);
    }
  });

  it('clears the formula when the type changes to text', async () => {
    await renderEditor();
    fireEvent.click(details('Details for Bonus'));

    await chooseOption(screen.getAllByLabelText('Type')[1]!, 'Text');

    expect(screen.queryByLabelText('Formula')).not.toBeInTheDocument();
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());
    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    const saved = vi.mocked(commands.saveSystem).mock.calls[0]![0].fields[1]!;
    expect((saved as { formula?: string | null }).formula ?? undefined).toBeUndefined();
  });

  it('saves the formula', async () => {
    await renderEditor();
    fireEvent.click(details('Details for Bonus'));

    setFormula('brawn / 2');
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());

    await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
    expect(vi.mocked(commands.saveSystem).mock.calls[0]![0].fields[1]).toMatchObject({
      key: 'bonus',
      formula: 'brawn / 2',
    });
  });

  it('counts a formula change as an unsaved edit', async () => {
    await renderEditor();
    fireEvent.click(details('Details for Bonus'));

    setFormula('brawn / 2');
    fireEvent.click(screen.getByRole('link', { name: /Back to game systems/ }));

    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });
});

describe('system editor: formula problems', () => {
  it.each([
    [{ kind: 'Syntax', at: 3 }, 'Check the formula near character 4.'],
    [{ kind: 'TooLong', max: 256 }, 'The formula is longer than 256 characters.'],
    [{ kind: 'UnknownFunction', name: 'sqrt' }, 'Unknown function sqrt.'],
    [{ kind: 'WrongArgCount', name: 'floor' }, 'Wrong number of arguments for floor.'],
    [
      { kind: 'UnknownField', name: 'ghost' },
      'Unknown field: ghost. Use the key of another field.',
    ],
    [{ kind: 'NotNumeric', name: 'notes' }, 'notes is not a number or modifier field.'],
    [{ kind: 'Cycle', keys: ['a', 'b'] }, 'These fields depend on each other: a, b.'],
    [
      { kind: 'NotAllowed' },
      'A formula needs a number or modifier field without default, min or max.',
    ],
  ] as [FormulaProblem, string][])(
    'shows %j inline as a translated message',
    async (problem, message) => {
      await renderEditor(
        groupedSystemBuilder([], [computedField('bonus', 'bad', { label: 'Bonus' })]),
        failingWith(problem),
      );

      const toggle = await screen.findByRole('button', { name: 'Details for Bonus, has an error' });
      fireEvent.click(toggle);

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
    },
  );

  it('blocks Save while a formula has a problem and frees it once fixed', async () => {
    await renderEditor(modifier(), failingWith({ kind: 'Syntax', at: 0 }));
    fireEvent.click(details('Details for Bonus'));

    setFormula('bad');
    await screen.findByRole('alert');
    expect(saveButton()).toBeDisabled();

    setFormula('brawn / 2');
    await waitFor(() => expect(saveButton()).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('flags a formula next to a default without asking the core', async () => {
    await renderEditor(
      groupedSystemBuilder(
        [],
        [computedField('bonus', 'brawn / 2', { label: 'Bonus', default: 3 })],
      ),
    );

    expect(details('Details for Bonus, has an error')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });
});

describe('system editor: checking formulas', () => {
  const checking = () => screen.queryByText(/Checking formulas…/);

  it('says so while the formulas are pending, then stops', async () => {
    await renderEditor();
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(details('Details for Bonus'));

    setFormula('brawn / 2');

    expect(checking()).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Preview' })).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => expect(checking()).not.toBeInTheDocument());
    expect(screen.getByRole('region', { name: 'Preview' })).toHaveAttribute('aria-busy', 'false');
  });

  it('does not recheck when only a label changes', async () => {
    await renderEditor();
    await waitFor(() => expect(saveButton()).toBeEnabled());

    fireEvent.change(screen.getAllByLabelText('Label')[1]!, { target: { value: 'Mod' } });

    expect(checking()).not.toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it('reports a failed check and keeps Save enabled', async () => {
    await renderEditor(modifier(), () => {
      throw new Error('boom');
    });

    expect(await screen.findByText('Formulas could not be checked.')).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });
});

describe('system editor preview: computed fields', () => {
  const preview = () => screen.getByRole('region', { name: 'Preview' });

  it('shows the value computed by the core', async () => {
    await renderEditor(modifier(), (_fields, values) => ({
      values: { ...values, bonus: 2 },
      problems: {},
    }));

    const label = await within(preview()).findByText('Bonus');
    await waitFor(() => expect(label.parentElement).toHaveTextContent('2'));
  });

  it('flags a computed field whose formula has a problem', async () => {
    await renderEditor(
      groupedSystemBuilder([], [computedField('bonus', 'bad', { label: 'Bonus' })]),
      failingWith({ kind: 'Syntax', at: 0 }),
    );

    expect(await within(preview()).findByText(/has an error in the editor/)).toBeInTheDocument();
  });
});
