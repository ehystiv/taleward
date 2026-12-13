import { fireEvent, screen, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { fieldBuilder, groupedSystemBuilder } from '../../test/builders';
import { renderSystemEditorFor } from '../../test/systemEditorPage';

vi.mock('../../bindings');
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ onDragDropEvent: () => Promise.resolve(() => {}) }),
}));

const abilities = { id: 'abilities', label: 'Abilities' };
const saves = { id: 'saves', label: 'Saves' };

const system = () =>
  groupedSystemBuilder(
    [abilities, saves],
    [
      fieldBuilder('hp', { label: 'Wounds', role: 'hp', default: 30 }),
      fieldBuilder('brawn', {
        label: 'Brawn',
        group: 'abilities',
        default: 14,
        min: 1,
        max: 30,
        help: 'Raw strength.',
      }),
      fieldBuilder('finesse', { label: 'Finesse', group: 'abilities' }),
      fieldBuilder('save_dex', { label: 'Save DEX', group: 'saves', default: 2 }),
      fieldBuilder('luck', { label: 'Luck', default: 7 }),
    ],
  );

const preview = () => screen.getByRole('region', { name: 'Preview' });
const sheet = () => within(preview()).getByRole('tabpanel', { name: 'Sheet' });
const form = () => within(preview()).getByRole('tabpanel', { name: 'Form' });
const openForm = () => fireEvent.mouseDown(within(preview()).getByRole('tab', { name: 'Form' }));
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('system editor preview', () => {
  it('shows a Preview region with the Sheet tab selected and a Form tab', async () => {
    await renderSystemEditorFor(system());

    const tabs = within(preview()).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Sheet', 'Form']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
  });

  it('makes the tab panel focusable so the keyboard can scroll it', async () => {
    await renderSystemEditorFor(system());

    expect(sheet()).toHaveAttribute('tabindex', '0');
  });

  it('titles the sheet "Sample NPC"', async () => {
    await renderSystemEditorFor(system());

    expect(within(sheet()).getByText('Sample NPC')).toBeInTheDocument();
  });

  it('lists the group blocks in draft order and the ungrouped fields last', async () => {
    await renderSystemEditorFor(system());

    const text = sheet().textContent ?? '';
    const positions = ['Brawn', 'Save DEX', 'Luck'].map((word) => text.indexOf(word));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('follows a group reorder of the draft without saving', async () => {
    await renderSystemEditorFor(system());

    click('Move Saves up');

    const text = sheet().textContent ?? '';
    expect(text.indexOf('Save DEX')).toBeLessThan(text.indexOf('Brawn'));
    expect(commands.saveSystem).not.toHaveBeenCalled();
  });

  it('shows the "Other" heading when there is more than one section', async () => {
    await renderSystemEditorFor(system());

    expect(within(sheet()).getByRole('heading', { name: 'Other' })).toBeInTheDocument();
  });

  it('omits the "Other" heading when there is a single section', async () => {
    await renderSystemEditorFor(
      groupedSystemBuilder([], [fieldBuilder('brawn', { label: 'Brawn' })]),
    );

    expect(within(sheet()).queryByRole('heading', { name: 'Other' })).not.toBeInTheDocument();
  });

  it('shows the default of a field', async () => {
    await renderSystemEditorFor(system());

    expect(within(sheet()).getByText('14')).toBeInTheDocument();
  });

  it('keeps a field without default visible and shows a dash for it', async () => {
    await renderSystemEditorFor(system());

    expect(within(sheet()).getByText('Finesse')).toBeInTheDocument();
    expect(within(sheet()).getAllByText('—')).toHaveLength(1);
  });

  it('shows a role field in its role box and not again in a group block', async () => {
    await renderSystemEditorFor(system());

    expect(within(sheet()).getAllByText('Wounds')).toHaveLength(1);
    expect(within(sheet()).getByText('30')).toBeInTheDocument();
  });

  it('updates when a group is renamed, without saving', async () => {
    await renderSystemEditorFor(system());

    fireEvent.change(screen.getAllByLabelText('Group label')[1]!, { target: { value: 'Throws' } });

    expect(within(sheet()).getByText('Throws')).toBeInTheDocument();
    expect(within(sheet()).queryByText('Saves')).not.toBeInTheDocument();
    expect(commands.saveSystem).not.toHaveBeenCalled();
  });

  it('updates when a field is added, without saving', async () => {
    await renderSystemEditorFor(system());

    click('Add field');
    const labels = screen.getAllByLabelText('Label');
    fireEvent.change(labels[labels.length - 1]!, { target: { value: 'Grit' } });

    expect(within(sheet()).getByText('Grit')).toBeInTheDocument();
    expect(commands.saveSystem).not.toHaveBeenCalled();
  });

  it('shows the form tab fieldsets in group order, ungrouped last', async () => {
    await renderSystemEditorFor(system());

    openForm();

    const legends = within(form())
      .getAllByRole('group')
      .map((fieldset) => fieldset.querySelector('legend')?.textContent);
    expect(legends).toEqual(['Abilities', 'Saves', 'Other stats']);
  });

  it('prefills the form tab with the defaults', async () => {
    await renderSystemEditorFor(system());

    openForm();

    expect(within(form()).getByLabelText(/Brawn/)).toHaveValue('14');
    expect(within(form()).getByLabelText(/Finesse/)).toHaveValue('');
  });

  it('drops a typed value when the default of that field changes in the editor', async () => {
    await renderSystemEditorFor(system());
    openForm();
    fireEvent.change(within(form()).getByLabelText(/Luck/), { target: { value: '99' } });

    fireEvent.click(screen.getByRole('button', { name: 'Details for Luck' }));
    fireEvent.change(screen.getByLabelText('Default'), { target: { value: '5' } });

    expect(within(form()).getByLabelText(/Luck/)).toHaveValue('5');
  });

  it('shows the range hint of a bounded number field in the form tab', async () => {
    await renderSystemEditorFor(system());

    openForm();

    expect(within(form()).getByText('1–30')).toBeInTheDocument();
  });

  it('shows a help button only for fields with help text in the form tab', async () => {
    await renderSystemEditorFor(system());

    openForm();

    expect(within(form()).getByRole('button', { name: 'About Brawn' })).toBeInTheDocument();
    expect(within(form()).queryByRole('button', { name: 'About Finesse' })).not.toBeInTheDocument();
  });

  it('leaves out the system chip and the settings link in the preview', async () => {
    await renderSystemEditorFor(system());

    openForm();

    expect(within(preview()).queryByText(/Change game system in Settings/)).not.toBeInTheDocument();
    expect(within(preview()).queryByText(/Game system/)).not.toBeInTheDocument();
  });

  describe('with a field that has a validation problem', () => {
    const broken = () =>
      groupedSystemBuilder(
        [],
        [
          fieldBuilder('ok', { label: 'Fine', default: 5 }),
          fieldBuilder('bad', { label: 'Resolve', default: 3, min: 5, max: 1 }),
        ],
      );

    it('shows a dash instead of its default', async () => {
      await renderSystemEditorFor(broken());

      expect(within(sheet()).getByText('Resolve')).toBeInTheDocument();
      expect(within(sheet()).getByText('5')).toBeInTheDocument();
      expect(within(sheet()).queryByText('3')).not.toBeInTheDocument();
      expect(within(sheet()).getAllByText('—')).toHaveLength(1);
    });

    it('marks it for screen readers', async () => {
      await renderSystemEditorFor(broken());

      expect(within(sheet()).getByText(/has an error in the editor/)).toBeInTheDocument();
    });

    it('leaves its form input empty', async () => {
      await renderSystemEditorFor(broken());

      openForm();

      expect(within(form()).getByLabelText(/Resolve/)).toHaveValue('');
    });

    it('announces the count of fields with an error as a status', async () => {
      await renderSystemEditorFor(broken());

      expect(within(preview()).getByRole('status')).toHaveTextContent(
        /^1 field with an error in the editor$/,
      );
    });
  });

  it('renders both rows when two fields share a key', async () => {
    await renderSystemEditorFor(
      groupedSystemBuilder(
        [],
        [fieldBuilder('dup', { label: 'First' }), fieldBuilder('dup', { label: 'Second' })],
      ),
    );

    expect(within(sheet()).getByText('First')).toBeInTheDocument();
    expect(within(sheet()).getByText('Second')).toBeInTheDocument();
  });

  it('asks to add a field when the system has none', async () => {
    await renderSystemEditorFor(groupedSystemBuilder([], [fieldBuilder('hp', { label: 'HP' })]));

    click('Remove field HP');

    expect(within(preview()).getByText('Add a field to see the preview.')).toBeInTheDocument();
  });

  it('keeps a field with a duplicate role visible on the sheet', async () => {
    await renderSystemEditorFor(
      groupedSystemBuilder(
        [],
        [
          fieldBuilder('hp', { label: 'Wounds', role: 'hp', default: 30 }),
          fieldBuilder('hp2', { label: 'Vigor', role: 'hp', default: 8 }),
        ],
      ),
    );

    expect(within(sheet()).getByText('Wounds')).toBeInTheDocument();
    expect(within(sheet()).getByText('Vigor')).toBeInTheDocument();
  });

  it('marks a role box whose field has an error', async () => {
    await renderSystemEditorFor(
      groupedSystemBuilder(
        [],
        [fieldBuilder('hp', { label: 'Wounds', role: 'hp', min: 5, max: 1, default: 3 })],
      ),
    );

    expect(within(sheet()).getByText(/has an error in the editor/)).toBeInTheDocument();
  });

  it('renders the sections of two groups that share a label without key warnings', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderSystemEditorFor(
      groupedSystemBuilder(
        [
          { id: 'a', label: 'Same' },
          { id: 'b', label: 'Same' },
        ],
        [
          fieldBuilder('one', { label: 'One', group: 'a', default: 1 }),
          fieldBuilder('two', { label: 'Two', group: 'b', default: 2 }),
        ],
      ),
    );
    expect(within(sheet()).getByText('One')).toBeInTheDocument();
    expect(within(sheet()).getByText('Two')).toBeInTheDocument();

    openForm();

    expect(within(form()).getByLabelText(/One/)).toBeInTheDocument();
    expect(within(form()).getByLabelText(/Two/)).toBeInTheDocument();
    // Unrelated query warnings from the mocked bindings are ignored.
    expect(error.mock.calls.filter(([message]) => /same key/.test(String(message)))).toEqual([]);
    error.mockRestore();
  });

  it('clears a typed value when its field becomes flagged', async () => {
    await renderSystemEditorFor(system());
    openForm();
    fireEvent.change(within(form()).getByLabelText(/Finesse/), { target: { value: '20' } });

    fireEvent.click(screen.getByRole('button', { name: 'Details for Finesse' }));
    fireEvent.change(screen.getByLabelText('Min'), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('Max'), { target: { value: '10' } });

    expect(within(form()).getByLabelText(/Finesse/)).toHaveValue('');
  });

  it('explains what the empty preview is for', async () => {
    await renderSystemEditorFor(groupedSystemBuilder([], []));

    expect(
      within(preview()).getByText('Fields you add appear here as you type.'),
    ).toBeInTheDocument();
  });

  it('starts with the narrow-layout disclosure open and toggles it with aria-expanded', async () => {
    await renderSystemEditorFor(system());

    const toggle = screen.getByRole('button', { name: 'Hide preview' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAttribute('aria-controls');

    fireEvent.click(toggle);

    expect(screen.getByRole('button', { name: 'Show preview' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});
