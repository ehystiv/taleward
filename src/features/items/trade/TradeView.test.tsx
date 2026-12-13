import { fireEvent, screen, within } from '@testing-library/react';
import { itemBuilder } from '../../../test/builders';
import { chooseOption } from '../../../test/chooseOption';
import { installFakeCore } from '../../../test/fakeCore';
import { renderWithProviders } from '../../../test/renderWithProviders';
import { useTradeStore } from './tradeStore';

vi.mock('../../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

type Seed = ReturnType<typeof itemBuilder>;

const item = (name: string, rarity: string | null, value: number | null): Seed => {
  const base = itemBuilder({ name });
  return { ...base, data: { ...base.data, rarity, value } as Seed['data'] };
};

const items = [
  item('Rope', 'common', 12),
  item('Lantern', 'rare', 400),
  item('Tide key', 'artifact', 150),
  item('Rock', null, null),
];

async function renderTrade() {
  useTradeStore.getState().clear();
  const core = installFakeCore({ entities: items });
  await renderWithProviders('/campaign/items');
  await screen.findByRole('heading', { name: 'Items' });
  fireEvent.click(screen.getByRole('button', { name: 'Trade' }));
  await screen.findByRole('region', { name: 'Catalog' });
  return core;
}

const catalog = () => screen.getByRole('region', { name: 'Catalog' });
const offered = () => screen.getByRole('region', { name: 'Player offer' });
const received = () => screen.getByRole('region', { name: "Other side's offer" });
const add = (name: string, side: 'player' | 'received') =>
  fireEvent.click(
    within(catalog()).getByRole('button', { name: `Add ${name} to the ${side} offer` }),
  );
const setField = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const catalogNames = () =>
  within(catalog())
    .getAllByRole('listitem')
    .map((li) => li.querySelector('span')!.textContent);

describe('trade catalog', () => {
  it.each([
    ['Name', ['Lantern', 'Rock', 'Rope', 'Tide key']],
    ['Value', ['Rock', 'Rope', 'Tide key', 'Lantern']],
    ['Rarity', ['Rope', 'Lantern', 'Tide key', 'Rock']],
  ])('sorts by %s', async (sort, expected) => {
    await renderTrade();

    await chooseOption(within(catalog()).getByLabelText('Sort by'), sort);

    expect(catalogNames()).toEqual(expected);
  });

  it('filters by the search text', async () => {
    await renderTrade();

    fireEvent.change(within(catalog()).getByLabelText('Search the catalog'), {
      target: { value: 'tide' },
    });

    expect(catalogNames()).toEqual(['Tide key']);
  });
});

describe('long catalog', () => {
  it('renders only the visible rows', async () => {
    // jsdom has no layout: give the scroll area a 600px viewport and rows 40px tall.
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40);
    useTradeStore.getState().clear();
    installFakeCore({
      entities: Array.from({ length: 250 }, (_, i) => item(`Item ${i}`, null, i)),
    });
    await renderWithProviders('/campaign/items');
    await screen.findByText('250 total');

    fireEvent.click(screen.getByRole('button', { name: 'Trade' }));

    await screen.findByRole('region', { name: 'Catalog' });
    expect(within(catalog()).getAllByRole('listitem').length).toBeLessThan(40);
  });
});

describe('trade offers', () => {
  it('adds an item at its value and raises the quantity when added again', async () => {
    await renderTrade();

    add('Rope', 'player');
    add('Rope', 'player');

    expect(within(offered()).getByLabelText('Quantity of Rope')).toHaveValue(2);
    expect(within(offered()).getByLabelText('Price of Rope')).toHaveValue(12);
    expect(within(offered()).getAllByText('24 gp').length).toBeGreaterThan(0);
  });

  it.each([
    ['Quantity of Rope', '0', 1],
    ['Quantity of Rope', '2.5', 1],
    ['Quantity of Rope', '3', 3],
    ['Price of Rope', '-1', 12],
    ['Price of Rope', '0', 0],
  ])('edits %s to "%s" and ends with %i', async (label, typed, expected) => {
    await renderTrade();
    add('Rope', 'player');

    setField(label, typed);
    fireEvent.blur(screen.getByLabelText(label));

    expect(screen.getByLabelText(label)).toHaveValue(expected);
  });

  it('keeps a free row with its own label and value, and removes rows', async () => {
    await renderTrade();

    fireEvent.click(within(received()).getByRole('button', { name: 'Free row' }));
    setField('Free row label', 'A favor owed');
    setField('Price of A favor owed', '110');

    expect(within(received()).getByText('110 gp')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove A favor owed' }));
    expect(screen.queryByLabelText('Free row label')).not.toBeInTheDocument();
  });

  it('judges the trade and clears everything', async () => {
    await renderTrade();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    add('Tide key', 'received');
    expect(screen.getByRole('status')).toHaveTextContent('Uneven trade');
    expect(screen.getByRole('status')).toHaveTextContent('The players gain 150 gp.');

    add('Rope', 'player');
    setField('Price of Rope', '146');
    expect(screen.getByRole('status')).toHaveTextContent('Fair trade');

    fireEvent.click(screen.getByRole('button', { name: 'Clear trade' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Quantity of Rope')).not.toBeInTheDocument();
  });
});
