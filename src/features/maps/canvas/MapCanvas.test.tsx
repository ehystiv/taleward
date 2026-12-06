import { I18nProvider } from '@lingui/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { i18n } from '../../../app/i18n';
import { createQueryClient } from '../../../app/queryClient';
import { useToastStore } from '../../../components/toast-store';
import { saveAllPending } from '../../entities/autosave';
import { commands } from '../../../bindings';
import { renderWithQuery } from '../../../test/renderWithQuery';
import { listen } from '@tauri-apps/api/event';
import type { MapChange } from '../../../bindings';
import { MapCanvas, type MapCanvasHandle, type SceneFactory } from './MapCanvas';
import { mapDetailBuilder, tokenBuilder } from './mapBuilders';
import type { MapSceneApi, SceneCallbacks } from './types';

vi.mock('../../../bindings');
vi.mock('@tauri-apps/api/event');

const fakeScene = (): MapSceneApi => ({
  setDetail: vi.fn(),
  setTool: vi.fn(),
  select: vi.fn(),
  setActiveToken: vi.fn(),
  setConditionColors: vi.fn(),
  setFogBrush: vi.fn(),
  setFogMask: vi.fn(),
  applyFog: vi.fn(),
  centerOn: vi.fn(),
  fit: vi.fn(),
  zoomBy: vi.fn(),
  toWorld: vi.fn((x, y) => ({ x: x * 2, y: y * 2 })),
  toScreen: vi.fn((x, y) => ({ x: x / 2, y: y / 2 })),
  visibleRect: vi.fn(() => ({ x: 1, y: 2, w: 3, h: 4 })),
  destroy: vi.fn(),
});

function setup(props: Partial<Parameters<typeof MapCanvas>[0]> = {}) {
  const scene = fakeScene();
  let callbacks!: SceneCallbacks;
  const createScene = vi.fn<SceneFactory>((_host, options) => {
    callbacks = options.callbacks;
    return Promise.resolve(scene);
  });
  const handlers = {
    onSelect: vi.fn(),
    onContextMenu: vi.fn(),
    onBackgroundClick: vi.fn(),
    onDoubleClick: vi.fn(),
    onAreaDrawn: vi.fn(),
    onAreaResize: vi.fn(),
    onDragOut: vi.fn(),
  };
  const ref = createRef<MapCanvasHandle>();
  const detail = mapDetailBuilder();
  const view = renderWithQuery(
    <MapCanvas
      detail={detail}
      tool="select"
      {...handlers}
      ref={ref}
      createScene={createScene}
      {...props}
    />,
  );
  return { scene, createScene, handlers, ref, detail, callbacks: () => callbacks, ...view };
}

const mask = { width: 4, height: 4, scale: 1, pngBase64: 'AAAA' };

beforeEach(() => {
  vi.mocked(listen).mockResolvedValue(vi.fn());
  vi.mocked(commands.listAssets).mockResolvedValue([]);
  vi.mocked(commands.moveToken).mockResolvedValue(tokenBuilder());
  vi.mocked(commands.setMapViewport).mockResolvedValue(null);
  vi.mocked(commands.fogMask).mockResolvedValue(mask);
  vi.mocked(commands.fogRect).mockResolvedValue(null);
  vi.mocked(commands.fogStrokeBegin).mockResolvedValue('s1');
});

describe('MapCanvas', () => {
  it('tells the user when the scene fails to start', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    setup({ createScene: () => Promise.reject(new Error('no webgl')) });

    await waitFor(() =>
      expect(useToastStore.getState().toasts.map((x) => x.text)).toContain(
        'The map could not be displayed.',
      ),
    );
    expect(console.error).toHaveBeenCalled();
  });

  it('starts the scene once on an accessible host element', async () => {
    const { createScene, scene } = setup();

    await waitFor(() => expect(scene.setTool).toHaveBeenCalledWith('select'));

    expect(screen.getByRole('application', { name: 'Map' })).toBeInTheDocument();
    expect(createScene).toHaveBeenCalledTimes(1);
  });

  it('forwards detail and tool changes to the scene instead of rebuilding it', async () => {
    const { scene, createScene, rerender, handlers, detail, queryClient } = setup();
    await waitFor(() => expect(scene.setTool).toHaveBeenCalled());
    const next = { ...detail, tokens: [tokenBuilder({ id: 't2' })] };

    rerender(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <MapCanvas detail={next} tool="pin" {...handlers} createScene={createScene} />
        </QueryClientProvider>
      </I18nProvider>,
    );

    await waitFor(() => expect(scene.setTool).toHaveBeenLastCalledWith('pin'));
    expect(scene.setDetail).toHaveBeenLastCalledWith(next, expect.any(Map));
    expect(createScene).toHaveBeenCalledTimes(1);
  });

  it('passes the active token and condition colors to the scene', async () => {
    const colors = new Map([['stunned', '#112233']]);
    const { scene } = setup({ activeTokenId: 't1', conditionColors: colors });

    await waitFor(() => expect(scene.setActiveToken).toHaveBeenCalledWith('t1'));
    expect(scene.setConditionColors).toHaveBeenCalledWith(colors);
  });

  it('forwards a token dragged out of the canvas', async () => {
    const { scene, callbacks, handlers } = setup();
    await waitFor(() => expect(scene.setTool).toHaveBeenCalled());
    const target = { kind: 'token', id: 't1' } as const;

    callbacks().onDragOut(target, { x: 700, y: 20 });

    expect(handlers.onDragOut).toHaveBeenCalledWith(target, { x: 700, y: 20 });
  });

  it('destroys the scene on unmount', async () => {
    const { scene, unmount } = setup();
    await waitFor(() => expect(scene.setTool).toHaveBeenCalled());

    unmount();

    expect(scene.destroy).toHaveBeenCalled();
  });

  it('destroys a scene that finished starting after unmount', async () => {
    const { scene, unmount } = setup();

    unmount();

    await waitFor(() => expect(scene.destroy).toHaveBeenCalled());
  });

  it('exposes the camera and coordinate helpers through the handle', async () => {
    const { scene, ref } = setup();
    await waitFor(() => expect(scene.setTool).toHaveBeenCalled());

    ref.current?.centerOn(1, 2);
    ref.current?.fit();
    ref.current?.zoomBy(2);
    ref.current?.select({ kind: 'pin', id: 'p1' });

    expect(scene.centerOn).toHaveBeenCalledWith(1, 2);
    expect(scene.fit).toHaveBeenCalled();
    expect(scene.zoomBy).toHaveBeenCalledWith(2);
    expect(scene.select).toHaveBeenCalledWith({ kind: 'pin', id: 'p1' });
    expect(ref.current?.screenToWorld(3, 4)).toEqual({ x: 6, y: 8 });
    expect(ref.current?.worldToScreen(6, 8)).toEqual({ x: 3, y: 4 });
    expect(ref.current?.visibleRect()).toEqual({ x: 1, y: 2, w: 3, h: 4 });
  });

  it('passes the scene callbacks on to the props and the core', async () => {
    const { scene, callbacks, handlers } = setup();
    await waitFor(() => expect(scene.setTool).toHaveBeenCalled());
    const target = { kind: 'token', id: 't1' } as const;

    callbacks().onSelect(target);
    callbacks().onContextMenu(target, { x: 1, y: 2 });
    callbacks().onBackgroundClick({ x: 3, y: 4 });
    callbacks().onDoubleClick(target);
    callbacks().onAreaDrawn({ x: 1, y: 2, w: 3, h: 4 });
    callbacks().onAreaResize('a1', { x: 5, y: 6, w: 7, h: 8 });
    callbacks().onMove(target, { x: 50, y: 75 });

    expect(handlers.onDoubleClick).toHaveBeenCalledWith(target);
    expect(handlers.onAreaDrawn).toHaveBeenCalledWith({ x: 1, y: 2, w: 3, h: 4 });
    expect(handlers.onAreaResize).toHaveBeenCalledWith('a1', { x: 5, y: 6, w: 7, h: 8 });
    expect(handlers.onSelect).toHaveBeenCalledWith(target);
    expect(handlers.onContextMenu).toHaveBeenCalledWith(target, { x: 1, y: 2 });
    expect(handlers.onBackgroundClick).toHaveBeenCalledWith({ x: 3, y: 4 });
    await waitFor(() => expect(commands.moveToken).toHaveBeenCalledWith('t1', 50, 75));
  });

  it('moves a pin with movePin', async () => {
    vi.mocked(commands.movePin).mockResolvedValue({} as never);
    const { scene, callbacks } = setup();
    await waitFor(() => expect(scene.setTool).toHaveBeenCalled());

    callbacks().onMove({ kind: 'pin', id: 'p1' }, { x: 5, y: 6 });

    await waitFor(() => expect(commands.movePin).toHaveBeenCalledWith('p1', 5, 6));
  });

  it('puts the sprite back when a move fails', async () => {
    vi.mocked(commands.moveToken).mockRejectedValue({ kind: 'Database', detail: 'x' });
    const { scene, callbacks, detail } = setup();
    await waitFor(() => expect(scene.setTool).toHaveBeenCalled());
    vi.mocked(scene.setDetail).mockClear();

    callbacks().onMove({ kind: 'token', id: 't1' }, { x: 50, y: 75 });

    await waitFor(() => expect(scene.setDetail).toHaveBeenCalledWith(detail, expect.any(Map)));
  });

  it('saves the camera once it stops moving', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { scene, callbacks, detail } = setup();
    await waitFor(() => expect(scene.setTool).toHaveBeenCalled());

    act(() => {
      callbacks().onCameraChange({ x: 1, y: 1, zoom: 1 });
      callbacks().onCameraChange({ x: 10, y: 20, zoom: 0.5 });
      vi.advanceTimersByTime(500);
    });

    expect(commands.setMapViewport).toHaveBeenCalledTimes(1);
    expect(commands.setMapViewport).toHaveBeenCalledWith(detail.map.id, {
      x: 10,
      y: 20,
      zoom: 0.5,
    });
    vi.useRealTimers();
  });

  it('saves a pending camera when the map closes', async () => {
    const { scene, callbacks, unmount } = setup();
    await waitFor(() => expect(scene.setTool).toHaveBeenCalled());
    callbacks().onCameraChange({ x: 7, y: 8, zoom: 2 });

    unmount();

    expect(commands.setMapViewport).toHaveBeenCalledWith('m1', { x: 7, y: 8, zoom: 2 });
  });

  it('saves a pending camera when the window is closing', async () => {
    const { scene, callbacks } = setup();
    await waitFor(() => expect(scene.setTool).toHaveBeenCalled());
    callbacks().onCameraChange({ x: 3, y: 4, zoom: 1.5 });

    await saveAllPending(createQueryClient());

    expect(commands.setMapViewport).toHaveBeenCalledWith('m1', { x: 3, y: 4, zoom: 1.5 });
  });

  describe('fog', () => {
    it('loads the mask and the brush into the scene', async () => {
      const brush = { mode: 'cover', radius: 120 } as const;
      const { scene } = setup({ fogBrush: brush });

      await waitFor(() => expect(scene.setFogMask).toHaveBeenCalledWith(mask));
      expect(scene.setFogBrush).toHaveBeenCalledWith(brush);
    });

    it('paints the ops the core publishes for this map only', async () => {
      let emit: (change: MapChange) => void = () => {};
      vi.mocked(listen).mockImplementation((_event, handler) => {
        emit = (payload) => (handler as (e: { payload: MapChange }) => void)({ payload });
        return Promise.resolve(vi.fn());
      });
      const { scene, detail } = setup();
      await waitFor(() => expect(scene.setFogMask).toHaveBeenCalled());
      await waitFor(() => expect(listen).toHaveBeenCalled());
      const op = { kind: 'Fill', data: 'cover' } as const;

      act(() => {
        emit({ kind: 'FogChanged', data: { mapId: detail.map.id, op } });
        emit({
          kind: 'FogChanged',
          data: { mapId: 'elsewhere', op: { kind: 'Fill', data: 'reveal' } },
        });
      });

      expect(scene.applyFog).toHaveBeenCalledTimes(1);
      expect(scene.applyFog).toHaveBeenCalledWith(op);
    });

    it('holds ops that arrive before the scene is ready and paints them after the mask', async () => {
      let emit: (change: MapChange) => void = () => {};
      vi.mocked(listen).mockImplementation((_event, handler) => {
        emit = (payload) => (handler as (e: { payload: MapChange }) => void)({ payload });
        return Promise.resolve(vi.fn());
      });
      const { scene, detail } = setup();
      await waitFor(() => expect(listen).toHaveBeenCalled());
      const op = { kind: 'Fill', data: 'cover' } as const;

      act(() => emit({ kind: 'FogChanged', data: { mapId: detail.map.id, op } }));
      await waitFor(() => expect(scene.setFogMask).toHaveBeenCalled());

      await waitFor(() => expect(scene.applyFog).toHaveBeenCalledWith(op));
    });

    it('sends a dragged rectangle and a brush stroke to the core', async () => {
      const { scene, callbacks } = setup();
      await waitFor(() => expect(scene.setTool).toHaveBeenCalled());
      const rect = { x: 1, y: 2, w: 3, h: 4 };

      callbacks().fog.rect(rect, 'cover');
      await callbacks().fog.begin('reveal');
      await callbacks().fog.add('s1', [{ x: 1, y: 1 }], 30);
      await callbacks().fog.end('s1');

      await waitFor(() =>
        expect(commands.fogRect).toHaveBeenCalledWith('m1', { rect, mode: 'cover' }),
      );
      expect(commands.fogStrokeBegin).toHaveBeenCalledWith('m1', 'reveal');
      expect(commands.fogStrokeAdd).toHaveBeenCalledWith('s1', [{ x: 1, y: 1 }], 30);
      expect(commands.fogStrokeEnd).toHaveBeenCalledWith('s1');
    });
  });
});
