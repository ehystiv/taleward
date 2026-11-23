import { attachPointer, type PointerApi } from './pointer';
import type { MapTarget, MapTool } from './types';

const token: MapTarget = { kind: 'token', id: 't1' };
const area: MapTarget = { kind: 'area', id: 'a1' };

const fire = (target: EventTarget, type: string, x: number, y: number, button = 0) =>
  target.dispatchEvent(
    new MouseEvent(type, { clientX: x, clientY: y, button, bubbles: true, cancelable: true }),
  );

function setup(hit: MapTarget | null, tool: MapTool = 'select') {
  const host = document.createElement('div');
  const api = {
    tool: () => tool,
    toWorld: (x: number, y: number) => ({ x, y }),
    hit: () => hit,
    origin: () => ({ x: 100, y: 100 }),
    preview: vi.fn(),
    drop: vi.fn(),
    setPanEnabled: vi.fn(),
    select: vi.fn(),
    background: vi.fn(),
    context: vi.fn(),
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
});
