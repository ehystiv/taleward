import { attachPointer, type PointerApi } from './pointer';
import type { MapTarget, MapTool } from './types';

const token: MapTarget = { kind: 'token', id: 't1' };
const area: MapTarget = { kind: 'area', id: 'a1' };

const fire = (target: EventTarget, type: string, x: number, y: number, button = 0) =>
  target.dispatchEvent(
    new MouseEvent(type, { clientX: x, clientY: y, button, bubbles: true, cancelable: true }),
  );

function setup(
  hit: MapTarget | null,
  tool: MapTool = 'select',
  grip: ReturnType<PointerApi['grip']> = null,
) {
  const host = document.createElement('div');
  host.getBoundingClientRect = () => new DOMRect(0, 0, 500, 400);
  const api = {
    tool: () => tool,
    toWorld: (x: number, y: number) => ({ x, y }),
    hit: () => hit,
    origin: () => ({ x: 100, y: 100 }),
    preview: vi.fn(),
    drop: vi.fn(),
    dragOut: vi.fn(),
    setPanEnabled: vi.fn(),
    select: vi.fn(),
    background: vi.fn(),
    context: vi.fn(),
    doubleClick: vi.fn(),
    grip: () => grip,
    sketch: vi.fn(),
    drawn: vi.fn(),
    resized: vi.fn(),
    fogStart: vi.fn(),
    fogMove: vi.fn(),
    fogEnd: vi.fn(),
    hover: vi.fn(),
    fogRect: vi.fn(),
  } satisfies PointerApi;
  const detach = attachPointer(host, api);
  return { host, api, detach };
}

describe('attachPointer', () => {
  it('selects the object under a click', () => {
    const { host, api } = setup(token);

    fire(host, 'pointerdown', 100, 100);
    fire(window, 'pointerup', 100, 100);

    expect(api.select).toHaveBeenCalledWith(token);
    expect(api.drop).not.toHaveBeenCalled();
  });

  it('clears the selection and reports a click on the background', () => {
    const { host, api } = setup(null);

    fire(host, 'pointerdown', 5, 6);
    fire(window, 'pointerup', 5, 6);

    expect(api.select).toHaveBeenCalledWith(null);
    expect(api.background).toHaveBeenCalledWith({ x: 5, y: 6 });
  });

  it('drags an object keeping the grab offset and drops it where the pointer ends', () => {
    const { host, api } = setup(token);

    fire(host, 'pointerdown', 110, 110);
    fire(window, 'pointermove', 150, 130);
    fire(window, 'pointerup', 150, 130);

    expect(api.setPanEnabled).toHaveBeenNthCalledWith(1, false);
    expect(api.preview).toHaveBeenCalledWith(token, { x: 140, y: 120 });
    expect(api.drop).toHaveBeenCalledWith(token, { x: 140, y: 120 });
    expect(api.setPanEnabled).toHaveBeenLastCalledWith(true);
  });

  it.each([
    ['right of the canvas', 600, 100],
    ['below the canvas', 100, 450],
    ['left of the canvas', -10, 100],
  ])('reports a token released %s instead of dropping it', (_, x, y) => {
    const { host, api } = setup(token);

    fire(host, 'pointerdown', 100, 100);
    fire(window, 'pointermove', x, y);
    fire(window, 'pointerup', x, y);

    expect(api.dragOut).toHaveBeenCalledWith(token, { x, y });
    expect(api.drop).not.toHaveBeenCalled();
  });

  it('drops a pin released outside the canvas', () => {
    const pin: MapTarget = { kind: 'pin', id: 'p1' };
    const { host, api } = setup(pin);

    fire(host, 'pointerdown', 100, 100);
    fire(window, 'pointermove', 600, 100);
    fire(window, 'pointerup', 600, 100);

    expect(api.drop).toHaveBeenCalled();
    expect(api.dragOut).not.toHaveBeenCalled();
  });

  it('treats a tiny movement as a click', () => {
    const { host, api } = setup(token);

    fire(host, 'pointerdown', 100, 100);
    fire(window, 'pointermove', 101, 101);
    fire(window, 'pointerup', 101, 101);

    expect(api.select).toHaveBeenCalledWith(token);
    expect(api.preview).not.toHaveBeenCalled();
  });

  it('leaves the drag to the map pan when it starts on a text area', () => {
    const { host, api } = setup(area);

    fire(host, 'pointerdown', 10, 10);
    fire(window, 'pointermove', 80, 80);
    fire(window, 'pointerup', 80, 80);

    expect(api.setPanEnabled).not.toHaveBeenCalledWith(false);
    expect(api.drop).not.toHaveBeenCalled();
  });

  it('ignores objects unless the select tool is active', () => {
    const { host, api } = setup(token, 'pan');

    fire(host, 'pointerdown', 100, 100);
    fire(window, 'pointerup', 100, 100);

    expect(api.select).toHaveBeenCalledWith(null);
  });

  it('ignores a press that is cancelled', () => {
    const { host, api } = setup(token);

    fire(host, 'pointerdown', 100, 100);
    fire(window, 'pointercancel', 100, 100);

    expect(api.select).not.toHaveBeenCalled();
    expect(api.setPanEnabled).toHaveBeenLastCalledWith(true);
  });

  it('opens the context menu of an object and suppresses the browser menu', () => {
    const { host, api } = setup(token);

    fire(host, 'contextmenu', 30, 40, 2);

    expect(api.context).toHaveBeenCalledWith(token, { x: 30, y: 40 });
  });

  it('suppresses the browser menu on empty ground without opening ours', () => {
    const { host, api } = setup(null);
    const event = new MouseEvent('contextmenu', { cancelable: true, bubbles: true });

    host.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(api.context).not.toHaveBeenCalled();
  });

  it('ignores presses of other buttons and stops listening once detached', () => {
    const { host, api, detach } = setup(token);

    fire(host, 'pointerdown', 1, 1, 2);
    detach();
    fire(host, 'pointerdown', 1, 1);
    fire(window, 'pointerup', 1, 1);

    expect(api.select).not.toHaveBeenCalled();
  });

  it('reports a second click on the same object as a double click', () => {
    const { host, api } = setup(token);

    for (let i = 0; i < 2; i++) {
      fire(host, 'pointerdown', 100, 100);
      fire(window, 'pointerup', 100, 100);
    }

    expect(api.doubleClick).toHaveBeenCalledTimes(1);
    expect(api.doubleClick).toHaveBeenCalledWith(token);
  });

  it('draws a rectangle with the area tool and reports it on release', () => {
    const { host, api } = setup(null, 'area');

    fire(host, 'pointerdown', 50, 60);
    fire(window, 'pointermove', 20, 10);
    fire(window, 'pointerup', 20, 10);

    expect(api.setPanEnabled).toHaveBeenNthCalledWith(1, false);
    expect(api.sketch).toHaveBeenCalledWith({ x: 20, y: 10, w: 30, h: 50 });
    expect(api.sketch).toHaveBeenLastCalledWith(null);
    expect(api.drawn).toHaveBeenCalledWith({ x: 20, y: 10, w: 30, h: 50 });
  });

  it('resizes the selected area from a grip around the fixed corner', () => {
    const { host, api } = setup(null, 'select', { areaId: 'a1', anchor: { x: 0, y: 0 } });

    fire(host, 'pointerdown', 100, 100);
    fire(window, 'pointermove', 140, 120);
    fire(window, 'pointerup', 140, 120);

    expect(api.resized).toHaveBeenCalledWith('a1', { x: 0, y: 0, w: 140, h: 120 });
    expect(api.drawn).not.toHaveBeenCalled();
    expect(api.drop).not.toHaveBeenCalled();
  });

  describe('fog tools', () => {
    it('paints from the press to the release without panning the map', () => {
      const { host, api } = setup(null, 'fog-brush');

      fire(host, 'pointerdown', 10, 10);
      fire(window, 'pointermove', 11, 10);
      fire(window, 'pointermove', 30, 40);
      fire(window, 'pointerup', 30, 40);

      expect(api.setPanEnabled).toHaveBeenNthCalledWith(1, false);
      expect(api.fogStart).toHaveBeenCalledWith({ x: 10, y: 10 });
      expect(api.fogMove).toHaveBeenNthCalledWith(1, { x: 11, y: 10 });
      expect(api.fogMove).toHaveBeenNthCalledWith(2, { x: 30, y: 40 });
      expect(api.fogEnd).toHaveBeenCalledTimes(1);
      expect(api.background).not.toHaveBeenCalled();
    });

    it('ends the stroke when the pointer is cancelled', () => {
      const { host, api } = setup(null, 'fog-brush');

      fire(host, 'pointerdown', 10, 10);
      fire(window, 'pointercancel', 10, 10);

      expect(api.fogEnd).toHaveBeenCalledTimes(1);
    });

    it('follows the pointer with the brush cursor and hides it on leave', () => {
      const { host, api } = setup(null, 'fog-brush');

      fire(host, 'pointermove', 7, 8);
      fire(host, 'pointerleave', 7, 8);

      expect(api.hover).toHaveBeenNthCalledWith(1, { x: 7, y: 8 });
      expect(api.hover).toHaveBeenNthCalledWith(2, null);
    });

    it('shows no brush cursor for other tools', () => {
      const { host, api } = setup(null, 'select');

      fire(host, 'pointermove', 7, 8);

      expect(api.hover).not.toHaveBeenCalled();
    });

    it('reports the dragged rectangle as fog, not as a text area', () => {
      const { host, api } = setup(null, 'fog-rect');

      fire(host, 'pointerdown', 50, 60);
      fire(window, 'pointermove', 120, 100);
      fire(window, 'pointerup', 120, 100);

      expect(api.fogRect).toHaveBeenCalledWith({ x: 50, y: 60, w: 70, h: 40 });
      expect(api.drawn).not.toHaveBeenCalled();
    });
  });
});
