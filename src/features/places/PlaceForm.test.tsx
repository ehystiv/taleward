import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { placeBuilder, summaryOf } from '../../test/builders';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const harbor = placeBuilder({ id: 'harbor', name: 'Harbor' });
const docks = placeBuilder({ id: 'docks', name: 'Docks' });
const pier = placeBuilder({ id: 'pier', name: 'Pier' });
const island = placeBuilder({ id: 'island', name: 'Island' });

async function editHarbor(placeTrees: FakeCore['placeTrees'] = {}) {
  installFakeCore({ entities: [harbor, docks, pier, island], placeTrees });
  await renderWithProviders('/campaign/places');
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Harbor' }));
  await screen.findByLabelText(/^Name/);
}

const parents = () => screen.getByRole('list', { name: 'Places' });
const parentOption = (name: string) => within(parents()).getByRole('button', { name });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));
const underIsland = { harbor: { ancestors: [summaryOf(island)], children: [] } };

describe('place form: located in', () => {
  it('hides the place itself and everything below it', async () => {
    await editHarbor({
      harbor: { ancestors: [], children: [summaryOf(docks)] },
      docks: { ancestors: [], children: [summaryOf(pier)] },
    });
    fireEvent.focus(screen.getByRole('searchbox', { name: 'Located in' }));

    await waitFor(() =>
      expect(within(parents()).queryByRole('button', { name: 'Pier' })).not.toBeInTheDocument(),
    );
    expect(within(parents()).queryByRole('button', { name: 'Harbor' })).not.toBeInTheDocument();
    expect(within(parents()).queryByRole('button', { name: 'Docks' })).not.toBeInTheDocument();
    expect(parentOption('Island')).toBeInTheDocument();
  });

  it('reads the place trees only once the picker is used', async () => {
    await editHarbor();

    expect(commands.placeTree).not.toHaveBeenCalledWith('docks');
    fireEvent.focus(screen.getByRole('searchbox', { name: 'Located in' }));

    await waitFor(() => expect(commands.placeTree).toHaveBeenCalledWith('harbor'));
  });

  it('filters the places by the search', async () => {
    await editHarbor();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Located in' }), {
      target: { value: 'isl' },
    });

    expect(
      within(parents())
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Island']);
  });

  it('saves the entity, then the new parent', async () => {
    await editHarbor();

    fireEvent.click(parentOption('Island'));
    save();

    await waitFor(() => expect(commands.setPlaceParent).toHaveBeenCalledWith('harbor', 'island'));
    expect(commands.updateEntity).toHaveBeenCalledOnce();
  });

  it('does not touch the parent when it did not change', async () => {
    await editHarbor(underIsland);
    await waitFor(() => expect(parentOption('Island')).toHaveAttribute('aria-pressed', 'true'));

    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Old harbor' } });
    save();

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(commands.setPlaceParent).not.toHaveBeenCalled();
  });

  it('moves the place to the top level with None', async () => {
    await editHarbor(underIsland);
    await waitFor(() => expect(parentOption('Island')).toHaveAttribute('aria-pressed', 'true'));

    fireEvent.click(parentOption('None'));
    save();

    await waitFor(() => expect(commands.setPlaceParent).toHaveBeenCalledWith('harbor', null));
  });

  it('counts a changed parent as an unsaved change', async () => {
    await editHarbor();

    fireEvent.click(parentOption('Island'));

    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('creates a new place inside the chosen parent in one step', async () => {
    installFakeCore({ entities: [island] });
    await renderWithProviders('/campaign/places');
    fireEvent.click(await screen.findByRole('button', { name: 'New place' }));
    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: 'Beach' } });

    fireEvent.click(parentOption('Island'));
    save();

    await waitFor(() =>
      expect(commands.createPlaceInside).toHaveBeenCalledWith(
        'island',
        expect.objectContaining({ name: 'Beach' }),
      ),
    );
  });

  it('keeps the form open when the core rejects the parent', async () => {
    await editHarbor();
    vi.mocked(commands.setPlaceParent).mockRejectedValueOnce({ kind: 'Invalid' });

    fireEvent.click(parentOption('Island'));
    save();

    await waitFor(() => expect(commands.setPlaceParent).toHaveBeenCalled());
    expect(screen.getByLabelText(/^Name/)).toBeInTheDocument();
  });
});
