import { listen } from '@tauri-apps/api/event';
import { act, screen, waitFor } from '@testing-library/react';
import { commands, type PlayerChange_Serialize as PlayerChange } from '../../bindings';
import {
  playerMapBuilder,
  playerPinBuilder,
  playerTokenBuilder,
  playerViewBuilder,
} from '../../test/playerBuilders';
import { renderWithQuery } from '../../test/renderWithQuery';
import type { PlayerSceneApi } from './canvas/playerScene';
import { PlayerScreen } from './PlayerScreen';

vi.mock('../../bindings');
vi.mock('@tauri-apps/api/event');

const fakeScene = (): PlayerSceneApi => ({
  setItems: vi.fn(),
  setActiveToken: vi.fn(),
  setFog: vi.fn(),
  applyFog: vi.fn(),
  showRect: vi.fn(),
  destroy: vi.fn(),
});

const fog = { width: 4, height: 2, scale: 1, pngBase64: 'AAAA' };
const withMap = (extra = {}) =>
  playerViewBuilder({
    map: playerMapBuilder(),
    tokens: [playerTokenBuilder()],
    pins: [playerPinBuilder()],
    fog,
    ...extra,
  });

async function setup(view = playerViewBuilder()) {
  vi.mocked(commands.playerView).mockResolvedValue(view);
  let emit: (change: PlayerChange) => void = () => {};
  vi.mocked(listen).mockImplementation((_event, handler) => {
    emit = (payload) => (handler as (e: { payload: PlayerChange }) => void)({ payload });
    return Promise.resolve(() => {});
  });
  const scene = fakeScene();
  const createScene = vi.fn(() => Promise.resolve(scene));
  renderWithQuery(<PlayerScreen createScene={createScene} />);
  await waitFor(() => expect(commands.playerView).toHaveBeenCalled());
  await waitFor(() =>
    expect(listen).toHaveBeenCalledWith('player://changed', expect.any(Function)),
  );
  return { scene, createScene, emit: (c: PlayerChange) => act(() => emit(c)) };
}

describe('PlayerScreen', () => {
  it('waits for the game master when nothing is shown', async () => {
    const { createScene } = await setup();

    expect(await screen.findByText('Waiting for the game master')).toBeInTheDocument();
    expect(createScene).not.toHaveBeenCalled();
  });

  it('draws the shown map with its tokens, pins and fog', async () => {
    const view = withMap({ activeTokenId: 't1' });
    const { scene, createScene } = await setup(view);

    await waitFor(() => expect(scene.setFog).toHaveBeenCalledWith(fog));
    expect(createScene).toHaveBeenCalledWith(expect.any(HTMLElement), view.map);
    expect(scene.setItems).toHaveBeenCalledWith(view.tokens, view.pins);
    expect(scene.setActiveToken).toHaveBeenCalledWith('t1');
    expect(scene.showRect).toHaveBeenCalledWith(null);
    expect(screen.queryByText('Waiting for the game master')).not.toBeInTheDocument();
  });

  it('shows the image fullscreen with its title', async () => {
    await setup(playerViewBuilder({ image: { path: '/c/ogre.png', title: 'Maren Holt' } }));

    expect(await screen.findByRole('img', { name: 'Maren Holt' })).toHaveAttribute(
      'src',
      'asset://localhost//c/ogre.png',
    );
    expect(screen.getByText('Maren Holt', { selector: 'figcaption' })).toBeInTheDocument();
  });

  it('covers everything with black when blank', async () => {
    await setup(playerViewBuilder({ blank: true }));

    expect(await screen.findByTestId('blank')).toBeInTheDocument();
  });

  it('applies token, image, blank and camera deltas', async () => {
    const { scene, emit } = await setup(withMap());
    await waitFor(() => expect(scene.setFog).toHaveBeenCalled());

    await emit({ kind: 'TokenRemoved', data: 't1' });
    await waitFor(() => expect(scene.setItems).toHaveBeenLastCalledWith([], expect.any(Array)));

    await emit({ kind: 'ShowImage', data: { path: '/c/a.png', title: 'Ogre' } });
    expect(await screen.findByRole('img', { name: 'Ogre' })).toBeInTheDocument();
    await emit({ kind: 'HideImage' });
    await waitFor(() => expect(screen.queryByRole('img')).not.toBeInTheDocument());

    await emit({ kind: 'Blank', data: true });
    expect(await screen.findByTestId('blank')).toBeInTheDocument();

    const rect = { x: 10, y: 20, w: 300, h: 200 };
    await emit({ kind: 'ViewSent', data: rect });
    await waitFor(() => expect(scene.showRect).toHaveBeenLastCalledWith(rect));
    await emit({ kind: 'Fit' });
    await waitFor(() => expect(scene.showRect).toHaveBeenLastCalledWith(null));
  });

  it('paints fog strokes onto the mask and refetches on a reset', async () => {
    const { scene, emit } = await setup(withMap());
    await waitFor(() => expect(scene.setFog).toHaveBeenCalledTimes(1));

    await emit({ kind: 'FogChanged', data: { mapId: 'm1', op: { kind: 'Fill', data: 'cover' } } });
    expect(scene.applyFog).toHaveBeenCalledWith({ kind: 'Fill', data: 'cover' });
    expect(commands.playerView).toHaveBeenCalledTimes(1);

    await emit({ kind: 'FogChanged', data: { mapId: 'm1', op: { kind: 'Reset' } } });
    await waitFor(() => expect(commands.playerView).toHaveBeenCalledTimes(2));
  });

  it.each<PlayerChange>([{ kind: 'MapShown' }, { kind: 'Reloaded' }])(
    'refetches the whole view on $kind',
    async (change) => {
      const { emit } = await setup();

      await emit(change);

      await waitFor(() => expect(commands.playerView).toHaveBeenCalledTimes(2));
    },
  );

  it('only ever calls the player view command', async () => {
    const { emit } = await setup(withMap());
    await emit({ kind: 'Blank', data: true });

    const called = Object.entries(commands)
      .filter(([, fn]) => vi.isMockFunction(fn) && fn.mock.calls.length > 0)
      .map(([name]) => name);
    expect(called).toEqual(['playerView']);
  });
});
