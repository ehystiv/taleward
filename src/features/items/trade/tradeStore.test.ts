import { useTradeStore } from './tradeStore';

const tide = { id: 'i1', name: 'Tide key', value: 150 };

beforeEach(() => {
  useTradeStore.setState({ campaignId: null, offered: [], received: [] });
  useTradeStore.getState().bind('c1');
});

describe('trade store', () => {
  it('adds an item at its value, or at 0 without one', () => {
    const { addItem } = useTradeStore.getState();

    addItem('offered', tide);
    addItem('offered', { id: 'i2', name: 'Rock', value: null });

    expect(useTradeStore.getState().offered).toMatchObject([
      { label: 'Tide key', quantity: 1, price: 150 },
      { label: 'Rock', quantity: 1, price: 0 },
    ]);
  });

  it('raises the quantity when the same item is added to the same side again', () => {
    const { addItem } = useTradeStore.getState();

    addItem('offered', tide);
    addItem('offered', tide);
    addItem('received', tide);

    expect(useTradeStore.getState().offered).toHaveLength(1);
    expect(useTradeStore.getState().offered[0]?.quantity).toBe(2);
    expect(useTradeStore.getState().received[0]?.quantity).toBe(1);
  });

  it('keeps its own label and price when edited and removed', () => {
    const { addFree, update, remove } = useTradeStore.getState();
    addFree('received', 'A favor');
    const id = useTradeStore.getState().received[0]!.id;

    update('received', id, { label: 'A big favor', price: 110 });
    expect(useTradeStore.getState().received[0]).toMatchObject({
      label: 'A big favor',
      price: 110,
    });

    remove('received', id);
    expect(useTradeStore.getState().received).toEqual([]);
  });

  it('is kept for the same campaign and cleared for another', () => {
    useTradeStore.getState().addItem('offered', tide);

    useTradeStore.getState().bind('c1');
    expect(useTradeStore.getState().offered).toHaveLength(1);

    useTradeStore.getState().bind('c2');
    expect(useTradeStore.getState().offered).toEqual([]);
  });

  it('clears both sides', () => {
    useTradeStore.getState().addItem('offered', tide);
    useTradeStore.getState().addItem('received', tide);

    useTradeStore.getState().clear();

    expect(useTradeStore.getState()).toMatchObject({ offered: [], received: [] });
  });
});
