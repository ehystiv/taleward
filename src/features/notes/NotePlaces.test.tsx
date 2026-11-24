import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { noteBuilder, placeBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const harbor = placeBuilder({ id: 'harbor', name: 'Harbor' });
const docks = placeBuilder({ id: 'docks', name: 'Docks' });
const note = noteBuilder({ id: 'rumours', name: 'Rumours' });

async function editNote(notePlaces: Record<string, string[]> = {}) {
  installFakeCore({ entities: [harbor, docks, note], notePlaces });
  await renderWithProviders('/campaign/notes');
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Rumours' }));
  await screen.findByLabelText(/^Name/);
}

const places = () => screen.getByRole('list', { name: 'Places' });
const chosen = () => screen.queryByRole('list', { name: 'Chosen places' });
const pick = (name: string) => fireEvent.click(within(places()).getByRole('button', { name }));
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('note form: linked to', () => {
  it('links the note to several places, saved after the note', async () => {
    await editNote();

    pick('Harbor');
    pick('Docks');
    save();

    await waitFor(() =>
      expect(commands.setNotePlaces).toHaveBeenCalledWith('rumours', ['harbor', 'docks']),
    );
    expect(commands.updateEntity).toHaveBeenCalledOnce();
  });

  it('removes a place with its chip', async () => {
    await editNote({ rumours: ['harbor', 'docks'] });

    fireEvent.click(await screen.findByRole('button', { name: 'Remove Harbor' }));
    save();

    await waitFor(() => expect(commands.setNotePlaces).toHaveBeenCalledWith('rumours', ['docks']));
  });

  it('shows the stored places as chips', async () => {
    await editNote({ rumours: ['harbor'] });

    await waitFor(() => expect(chosen()).toHaveTextContent('Harbor'));
  });

  it('leaves the places alone when they did not change', async () => {
    await editNote({ rumours: ['harbor'] });
    await waitFor(() => expect(chosen()).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Old rumours' } });
    save();

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(commands.setNotePlaces).not.toHaveBeenCalled();
  });

  it('counts a changed place list as an unsaved change', async () => {
    await editNote();

    pick('Harbor');

    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('links a new note once it is created', async () => {
    installFakeCore({ entities: [harbor] });
    await renderWithProviders('/campaign/notes');
    fireEvent.click(await screen.findByRole('button', { name: 'New note' }));
    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: 'Tides' } });

    pick('Harbor');
    save();

    await waitFor(() =>
      expect(commands.setNotePlaces).toHaveBeenCalledWith(expect.any(String), ['harbor']),
    );
  });
});

describe('note form: a failed second step', () => {
  it('does not create the note again on retry', async () => {
    installFakeCore({ entities: [harbor] });
    await renderWithProviders('/campaign/notes');
    fireEvent.click(await screen.findByRole('button', { name: 'New note' }));
    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: 'Tides' } });
    pick('Harbor');
    vi.mocked(commands.setNotePlaces).mockRejectedValueOnce({ kind: 'Invalid' });

    save();
    await waitFor(() => expect(commands.setNotePlaces).toHaveBeenCalledTimes(1));
    save();

    await waitFor(() => expect(commands.setNotePlaces).toHaveBeenCalledTimes(2));
    expect(commands.createEntity).toHaveBeenCalledOnce();
    expect(commands.updateEntity).toHaveBeenCalledOnce();
  });
});

describe('note sheet: linked to', () => {
  it('lists the places and opens one', async () => {
    installFakeCore({ entities: [harbor, note], notePlaces: { rumours: ['harbor'] } });
    await renderWithProviders('/campaign/notes?open=rumours');
    const sheet = await screen.findByRole('dialog', { name: 'Rumours' });

    fireEvent.click(await within(sheet).findByRole('button', { name: 'Harbor' }));

    expect(await screen.findByRole('dialog', { name: 'Harbor' })).toBeInTheDocument();
  });

  it('shows nothing for a note without places', async () => {
    installFakeCore({ entities: [note] });
    await renderWithProviders('/campaign/notes?open=rumours');
    const sheet = await screen.findByRole('dialog', { name: 'Rumours' });

    await waitFor(() => expect(commands.notePlaces).toHaveBeenCalled());
    expect(within(sheet).queryByText('Linked to')).not.toBeInTheDocument();
  });
});
