import { fireEvent, screen, within } from '@testing-library/react';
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
  it('shows where the place is and what it contains, in order', async () => {
    const sheet = await openSheet({
      harbor: {
        ancestors: [summaryOf(lighthouse)],
        children: [summaryOf(docks), summaryOf(lighthouse)],
      },
    });

    const located = await within(sheet).findByRole('region', { name: 'Located in' });
    const contains = within(sheet).getByRole('region', { name: 'Contains' });

    expect(within(located).getByRole('button', { name: 'Lighthouse' })).toBeInTheDocument();
    expect(
      within(contains)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Docks', 'Lighthouse']);
  });

  it('shows nothing for a place that is nowhere and holds nothing', async () => {
    const sheet = await openSheet({});

    await within(sheet).findByText('Harbor');
    expect(within(sheet).queryByText('Located in')).not.toBeInTheDocument();
    expect(within(sheet).queryByText('Contains')).not.toBeInTheDocument();
  });

  it('opens the sheet of a listed place', async () => {
    const sheet = await openSheet({ harbor: { ancestors: [], children: [summaryOf(docks)] } });

    fireEvent.click(await within(sheet).findByRole('button', { name: 'Docks' }));

    expect(await screen.findByRole('dialog', { name: 'Docks' })).toBeInTheDocument();
  });
});
