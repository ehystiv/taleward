import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { fieldBuilder, groupedSystemBuilder } from '../../test/builders';
import { renderSystemEditorFor } from '../../test/systemEditorPage';
import { optionLabels } from '../../test/chooseOption';

vi.mock('../../bindings');
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ onDragDropEvent: () => Promise.resolve(() => {}) }),
}));

const abilities = { id: 'abilities', label: 'Abilities' };
const saves = { id: 'saves', label: 'Saves' };
const senses = { id: 'senses', label: 'Senses' };

const grouped = () =>
  groupedSystemBuilder(
    [abilities, saves, senses],
    [
      fieldBuilder('brawn', { label: 'Brawn', group: 'abilities' }),
      fieldBuilder('finesse', { label: 'Finesse', group: 'abilities' }),
      fieldBuilder('save_dex', { label: 'Save DEX', group: 'saves' }),
      fieldBuilder('save_wis', { label: 'Save WIS', group: 'saves' }),
      fieldBuilder('pp', { label: 'Passive Perception', group: 'senses' }),
    ],
  );

const groupsRegion = () => {
  const section = screen.getByRole('group', { name: 'Groups' }) as HTMLDetailsElement;
  if (!section.open) fireEvent.click(screen.getByText('Groups'));
  return section;
};
const rows = () => within(groupsRegion()).queryAllByRole('listitem');
const labels = () =>
  within(groupsRegion())
    .queryAllByLabelText('Group label')
    .map((el) => (el as HTMLInputElement).value);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const confirmDialog = () => screen.findByRole('alertdialog');
const save = () => click('Save');
const savedSystem = async () => {
  await waitFor(() => expect(commands.saveSystem).toHaveBeenCalled());
  return vi.mocked(commands.saveSystem).mock.calls[0]![0];
};

describe('groups editor', () => {
  it('shows an empty state when the system has no groups', async () => {
    await renderSystemEditorFor(groupedSystemBuilder([], [fieldBuilder('hp')]));

    expect(within(groupsRegion()).getByText('No groups — fields show ungrouped.')).toBeVisible();
    expect(rows()).toHaveLength(0);
  });

  it('lists the groups in order', async () => {
    await renderSystemEditorFor(grouped());

    expect(labels()).toEqual(['Abilities', 'Saves', 'Senses']);
  });

  it('adds a group with an id taken from its label and saves it', async () => {
    await renderSystemEditorFor(groupedSystemBuilder([], [fieldBuilder('hp')]));

    click('Add group');
    fireEvent.change(screen.getByLabelText('Group label'), { target: { value: 'Saves' } });
    save();

    expect((await savedSystem()).groups).toEqual([saves]);
  });

  it('keeps the id of a group when its label is renamed', async () => {
    await renderSystemEditorFor(grouped());

    fireEvent.change(screen.getAllByLabelText('Group label')[1]!, { target: { value: 'Throws' } });
    save();

    expect((await savedSystem()).groups).toContainEqual({ id: 'saves', label: 'Throws' });
  });

  it('disables moving the first group up and the last group down', async () => {
    await renderSystemEditorFor(grouped());

    expect(screen.getByRole('button', { name: 'Move Abilities up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Senses down' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Saves up' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Move Saves down' })).toBeEnabled();
  });

  it('saves the groups in the order they were moved to', async () => {
    await renderSystemEditorFor(grouped());

    click('Move Saves up');
    save();

    expect((await savedSystem()).groups).toEqual([saves, abilities, senses]);
  });

  it('shows how many fields use each group', async () => {
    await renderSystemEditorFor(
      groupedSystemBuilder(
        [abilities, saves, senses],
        [
          fieldBuilder('brawn', { group: 'abilities' }),
          fieldBuilder('finesse', { group: 'abilities' }),
          fieldBuilder('save_dex', { group: 'saves' }),
        ],
      ),
    );

    expect(rows().map((row) => within(row).getByText(/fields?$/).textContent)).toEqual([
      '2 fields',
      '1 field',
      '0 fields',
    ]);
  });

  it('removes a group without fields at once', async () => {
    await renderSystemEditorFor(
      groupedSystemBuilder([abilities, senses], [fieldBuilder('brawn', { group: 'abilities' })]),
    );

    click('Remove group Senses');

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(labels()).toEqual(['Abilities']);
  });

  it('asks before removing a group that has fields, then leaves them ungrouped', async () => {
    await renderSystemEditorFor(grouped());

    click('Remove group Saves');
    const dialog = await confirmDialog();
    expect(within(dialog).getByText('Remove group Saves?')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove group' }));
    save();

    const saved = await savedSystem();
    expect(saved.groups).toEqual([abilities, senses]);
    expect(saved.fields.map((f) => f.group ?? null)).toEqual([
      'abilities',
      'abilities',
      null,
      null,
      'senses',
    ]);
  });

  it('keeps the group when the removal is cancelled', async () => {
    await renderSystemEditorFor(grouped());

    click('Remove group Saves');
    fireEvent.click(within(await confirmDialog()).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(labels()).toEqual(['Abilities', 'Saves', 'Senses']);
  });

  it('closes the confirmation with Escape', async () => {
    await renderSystemEditorFor(grouped());

    click('Remove group Saves');
    fireEvent.keyDown(await confirmDialog(), { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(labels()).toContain('Saves');
  });

  it.each([
    ['a label already used', 'Saves'],
    ['a label already used in another case', ' SAVES '],
  ])('blocks Save on %s', async (_name, value) => {
    await renderSystemEditorFor(grouped());

    fireEvent.change(screen.getAllByLabelText('Group label')[2]!, { target: { value } });

    expect(await within(groupsRegion()).findByRole('alert')).toHaveTextContent(
      'Label already used.',
    );
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('blocks Save on a blank label', async () => {
    await renderSystemEditorFor(grouped());

    fireEvent.change(screen.getAllByLabelText('Group label')[2]!, { target: { value: '  ' } });

    expect(await within(groupsRegion()).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('removes a new blank group at once, without asking, and shows 0 fields', async () => {
    await renderSystemEditorFor(groupedSystemBuilder([], [fieldBuilder('hp')]));

    click('Add group');

    expect(within(groupsRegion()).getByText('0 fields')).toBeVisible();
    click('Remove group new group');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(rows()).toHaveLength(0);
  });

  it('keeps a blank new group out of the field select until it is labeled', async () => {
    await renderSystemEditorFor(groupedSystemBuilder([], [fieldBuilder('hp')]));

    click('Add group');
    const options = () => optionLabels(screen.getByLabelText('Group'));
    expect(await options()).toEqual(['No group']);

    const label = screen.getByLabelText('Group label');
    fireEvent.change(label, { target: { value: 'S' } });
    fireEvent.change(label, { target: { value: '  ' } });
    expect(await options()).toEqual(['No group']);
    fireEvent.change(label, { target: { value: 'Saves' } });
    fireEvent.blur(label);
    fireEvent.change(label, { target: { value: 'Saving throws' } });

    expect(await options()).toEqual(['No group', 'Saving throws']);
  });

  it('moves focus to Add group after removing a group at once', async () => {
    await renderSystemEditorFor(
      groupedSystemBuilder([abilities, senses], [fieldBuilder('brawn', { group: 'abilities' })]),
    );

    click('Remove group Senses');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add group' })).toHaveFocus());
  });

  it('names the fields that use the group in the confirmation', async () => {
    await renderSystemEditorFor(grouped());

    click('Remove group Saves');

    expect(await confirmDialog()).toHaveTextContent(
      '2 fields use this group: Save DEX and Save WIS. They are kept and show ungrouped.',
    );
  });
});
