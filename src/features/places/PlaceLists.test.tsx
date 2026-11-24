import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { placeBuilder, summaryOf } from '../../test/builders';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const harbor = placeBuilder({ id: 'harbor', name: 'Harbor' });
const docks = placeBuilder({ id: 'docks', name: 'Docks' });
const lighthouse = placeBuilder({ id: 'lighthouse', name: 'Lighthouse' });

async function openSheet(placeTrees: FakeCore['placeTrees']) {
  installFakeCore({ entities: [harbor, docks, lighthouse], placeTrees });
  await renderWithProviders('/campaign/places?open=harbor');
  return screen.findByRole('dialog', { name: 'Harbor' });
}

describe('place sheet lists', () => {
  it('shows the path of ancestors as links and what the place contains, in order', async () => {
    const sheet = await openSheet({
      harbor: {
        ancestors: [summaryOf(lighthouse), summaryOf(docks)],
        children: [summaryOf(docks), summaryOf(lighthouse)],
      },
    });

    const path = await within(sheet).findByRole('navigation', { name: 'Place path' });
    const contains = within(sheet).getByRole('region', { name: 'Contains' });

    expect(path).toHaveTextContent('Lighthouse›Docks›Harbor');
    expect(within(path).getAllByRole('button')).toHaveLength(2);
    expect(
      within(contains)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Docks', 'Lighthouse', 'New place inside']);
  });

  it('shows no path for a top-level place', async () => {
    const sheet = await openSheet({});

    await within(sheet).findByText('Contains');
    expect(within(sheet).queryByRole('navigation', { name: 'Place path' })).not.toBeInTheDocument();
  });

  it('opens the sheet of a listed place', async () => {
    const sheet = await openSheet({ harbor: { ancestors: [], children: [summaryOf(docks)] } });

    fireEvent.click(await within(sheet).findByRole('button', { name: 'Docks' }));

    expect(await screen.findByRole('dialog', { name: 'Docks' })).toBeInTheDocument();
  });
});

describe('new place inside', () => {
  it('creates the place inside the open one in one step', async () => {
    installFakeCore({ entities: [harbor, docks] });
    await renderWithProviders('/campaign/places?open=harbor');
    const sheet = await screen.findByRole('dialog', { name: 'Harbor' });

    fireEvent.click(await within(sheet).findByRole('button', { name: 'New place inside' }));
    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: 'Fish market' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(commands.createPlaceInside).toHaveBeenCalledWith(
        'harbor',
        expect.objectContaining({ type: 'place', name: 'Fish market' }),
      ),
    );
    expect(commands.createEntity).not.toHaveBeenCalled();
  });

  it('does not keep the parent for the next new place', async () => {
    installFakeCore({ entities: [harbor] });
    await renderWithProviders('/campaign/places?open=harbor');
    const sheet = await screen.findByRole('dialog', { name: 'Harbor' });
    fireEvent.click(await within(sheet).findByRole('button', { name: 'New place inside' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    fireEvent.click(screen.getByRole('button', { name: 'New place' }));
    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: 'Island' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(commands.createEntity).toHaveBeenCalled());
    expect(commands.createPlaceInside).not.toHaveBeenCalled();
  });
});
