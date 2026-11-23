import { publishFog, subscribeFog } from './fogBus';

const reset = { kind: 'Reset' } as const;

describe('fog bus', () => {
  it('delivers an op only to listeners of its map', () => {
    const mine = vi.fn();
    const other = vi.fn();
    const stopMine = subscribeFog('m1', mine);
    const stopOther = subscribeFog('m2', other);

    publishFog({ mapId: 'm1', op: reset });

    expect(mine).toHaveBeenCalledWith(reset);
    expect(other).not.toHaveBeenCalled();
    stopMine();
    stopOther();
  });

  it('stops delivering after unsubscribe', () => {
    const listener = vi.fn();

    subscribeFog('m1', listener)();
    publishFog({ mapId: 'm1', op: reset });

    expect(listener).not.toHaveBeenCalled();
  });
});
