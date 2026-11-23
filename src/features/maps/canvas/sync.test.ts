import { syncById } from './sync';

type Item = { id: string; n: number };

const setup = () => {
  const registry = new Map<string, { n: number }>();
  const hooks = {
    create: vi.fn((item: Item) => ({ n: item.n })),
    update: vi.fn((view: { n: number }, item: Item) => void (view.n = item.n)),
    destroy: vi.fn(),
  };
  return { registry, hooks };
};

describe('syncById', () => {
  it('creates a view for each new item', () => {
    const { registry, hooks } = setup();

    syncById(
      registry,
      [
        { id: 'a', n: 1 },
        { id: 'b', n: 2 },
      ],
      hooks,
    );

    expect([...registry.keys()]).toEqual(['a', 'b']);
    expect(hooks.create).toHaveBeenCalledTimes(2);
  });

  it('updates an existing view in place instead of recreating it', () => {
    const { registry, hooks } = setup();
    syncById(registry, [{ id: 'a', n: 1 }], hooks);
    const view = registry.get('a');

    syncById(registry, [{ id: 'a', n: 9 }], hooks);

    expect(registry.get('a')).toBe(view);
    expect(view?.n).toBe(9);
    expect(hooks.create).toHaveBeenCalledTimes(1);
  });

  it('destroys the views of removed items', () => {
    const { registry, hooks } = setup();
    syncById(
      registry,
      [
        { id: 'a', n: 1 },
        { id: 'b', n: 2 },
      ],
      hooks,
    );
    const removed = registry.get('b');

    syncById(registry, [{ id: 'a', n: 1 }], hooks);

    expect(hooks.destroy).toHaveBeenCalledWith(removed);
    expect([...registry.keys()]).toEqual(['a']);
  });
});
