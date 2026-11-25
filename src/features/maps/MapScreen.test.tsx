import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { QueryClient } from '@tanstack/react-query';
import { commands, type MapChange, type MapPanel_Serialize } from '../../bindings';
import {
  folderBuilder,
  itemBuilder,
  npcBuilder,
  placeBuilder,
  summaryOf,
} from '../../test/builders';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { mapBuilder, mapSummaryBuilder } from '../../test/mapBuilders';
import { renderWithProviders } from '../../test/renderWithProviders';
import { saveAllPending } from '../entities/autosave';
import { applyMapChange } from './canvas/mapDetail';
import { areaBuilder, mapDetailBuilder, pinBuilder, tokenBuilder } from './canvas/mapBuilders';
import type { MapCanvasProps } from './canvas/MapCanvas';
import type { MapDetail } from './canvas/types';
import { useToastStore } from '../../components/toast-store';
import { useMapUiStore } from './mapUiStore';

vi.mock('../../bindings');
vi.mock('@tauri-apps/api/event', () => ({ listen: () => Promise.resolve(() => {}) }));

// The Pixi canvas is replaced by a double that exposes its props, so tests can play the pointer.
const canvas = vi.hoisted(() => ({
  props: null as MapCanvasProps | null,
  handle: {
    centerOn: vi.fn(),
    fit: vi.fn(),
    zoomBy: vi.fn(),
    select: vi.fn(),
    screenToWorld: vi.fn((x: number, y: number) => ({ x: x + 1000, y: y + 500 })),
    worldToScreen: vi.fn((x: number, y: number) => ({ x, y })),
    visibleRect: vi.fn(() => null),
  },
}));
vi.mock('./canvas/MapCanvas', async () => {
  const { useImperativeHandle } = await import('react');
  return {
    MapCanvas: (props: MapCanvasProps) => {
      canvas.props = props;
      useImperativeHandle(props.ref, () => canvas.handle);
      return <div role="application" aria-label="Map" />;
    },
  };
});

const props = () => {
  if (!canvas.props) throw new Error('canvas not rendered');
  return canvas.props;
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const closePopover = (name: string) =>
  fireEvent.keyDown(screen.getByRole('dialog', { name }), { key: 'Escape' });

const other = mapSummaryBuilder({ id: 'm2', name: 'Port Hallow' });
const emptyPanel: MapPanel_Serialize = {
  place: summaryOf(itemBuilder()),
  body: null,
  quests: [],
  notes: [],
};

interface Seed extends Partial<FakeCore> {
  detail?: Partial<MapDetail>;
  panel?: MapPanel_Serialize;
}

let queryClient: QueryClient;
/** What the core's `map://changed` event does to the cached map. */
const emit = (change: MapChange) =>
  queryClient.setQueryData<MapDetail>(['map', 'm1'], (d) => d && applyMapChange(d, change));

async function renderMap({ detail, panel = emptyPanel, ...core }: Seed = {}) {
  installFakeCore(core);
  const stored = mapDetailBuilder(detail);
  vi.mocked(commands.getMap).mockResolvedValue(stored);
  vi.mocked(commands.listMaps).mockResolvedValue([other]);
  vi.mocked(commands.mapPanel).mockResolvedValue(panel);
  vi.mocked(commands.setMapGrid).mockResolvedValue(stored.map);
  vi.mocked(commands.addToken).mockResolvedValue(tokenBuilder());
  vi.mocked(commands.updateToken).mockResolvedValue(tokenBuilder());
  vi.mocked(commands.removeToken).mockResolvedValue(null);
  vi.mocked(commands.updatePin).mockResolvedValue(pinBuilder());
  vi.mocked(commands.removePin).mockResolvedValue(null);
  vi.mocked(commands.updateArea).mockResolvedValue(areaBuilder());
  vi.mocked(commands.removeArea).mockResolvedValue(null);
  vi.mocked(commands.addPin).mockImplementation(async (_mapId, input) => {
    const pin = pinBuilder({ id: 'new-pin', ...input } as never);
    emit({ kind: 'PinUpserted', data: pin as never });
    return pin as never;
  });
  vi.mocked(commands.addArea).mockImplementation(async (_mapId, input) => {
    const area = areaBuilder({ id: 'new-area', ...input } as never);
    emit({ kind: 'AreaUpserted', data: area as never });
    return area as never;
  });
  const view = await renderWithProviders('/campaign/map/m1');
  queryClient = view.router.options.context.queryClient;
  await screen.findByRole('application', { name: 'Map' });
  return view;
}

beforeEach(() => {
  canvas.props = null;
  useMapUiStore.setState({ panelCollapsed: false });
});

describe('map tools', () => {
  it.each([
    ['Pan and zoom', 'pan'],
    ['Pin', 'pin'],
    ['Map link', 'link'],
    ['Text area', 'area'],
    ['Fog brush', 'fog-brush'],
    ['Fog rectangle', 'fog-rect'],
  ])('%s switches the canvas tool and Esc returns to Select', async (label, tool) => {
    await renderMap();

    click(label);
    expect(props().tool).toBe(tool);
    expect(screen.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(props().tool).toBe('select');
  });

  it.each([
    ['h', 'pan'],
    ['V', 'select'],
    ['p', 'pin'],
    ['l', 'link'],
    ['t', 'area'],
    ['b', 'fog-brush'],
    ['r', 'fog-rect'],
  ])('the %s key picks the %s tool', async (key, tool) => {
    await renderMap();

    fireEvent.keyDown(document.body, { key });

    expect(props().tool).toBe(tool);
  });

  it('the U key opens Add unit', async () => {
    await renderMap();

    fireEvent.keyDown(document.body, { key: 'u' });

    expect(await screen.findByRole('dialog', { name: 'Add unit' })).toBeInTheDocument();
  });

  it.each([
    ['with Ctrl', { key: 'p', ctrlKey: true }],
    ['repeated', { key: 'p', repeat: true }],
  ])('a letter key %s keeps the tool', async (_name, init) => {
    await renderMap();

    fireEvent.keyDown(document.body, init);

    expect(props().tool).toBe('select');
  });

  it('a letter typed in a field keeps the tool', async () => {
    await renderMap();
    const field = document.body.appendChild(document.createElement('input'));

    fireEvent.keyDown(field, { key: 'p' });
    field.remove();

    expect(props().tool).toBe('select');
  });

  it.each(['Battle notes'])('%s is disabled on a map without combat', async (label) => {
    await renderMap();

    const button = screen.getByRole('button', { name: label });
    fireEvent.click(button);

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('title', expect.stringContaining('need a combat map'));
    expect(props().tool).toBe('select');
  });

  it('shows the folder path above the map', async () => {
    const parent = folderBuilder({ id: 'f1', scope: 'map', name: 'Dungeons' });
    const child = folderBuilder({ id: 'f2', scope: 'map', name: 'Caves', parentId: 'f1' });
    await renderMap({
      folders: [parent, child],
      detail: { map: mapBuilder({ id: 'm1', name: 'Gullet', folderId: 'f2' }) },
    });

    const crumbs = await screen.findByRole('navigation', { name: 'Breadcrumb' });
    await waitFor(() => expect(crumbs).toHaveTextContent('Map ModeDungeonsCavesGullet'));
  });

  it('opens the linked map on a double click', async () => {
    const link = pinBuilder({ id: 'l1', kind: 'link', targetMapId: 'm2' });
    const { router } = await renderMap({ detail: { pins: [link] } });

    act(() => props().onDoubleClick({ kind: 'pin', id: 'l1' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign/map/m2'));
  });
});

describe('double click on a pin linked to an entity', () => {
  const lantern = placeBuilder({ id: 'lantern', name: 'Lantern Rock' });
  const pin = pinBuilder({ id: 'e1', targetEntityId: 'lantern' });
  const world = mapBuilder({ id: 'm1', kind: 'world' });
  const openPin = (seed: Seed) =>
    renderMap({ entities: [lantern], ...seed, detail: { pins: [pin], ...seed.detail } });

  it.each([
    ['a place with a map, on the world map', { kind: 'world' as const }, 'm9', '/campaign/map/m9'],
    [
      'a place without a map, on the world map',
      { kind: 'world' as const },
      undefined,
      '/campaign/places',
    ],
    ['a place on another map', { kind: 'interactive' as const }, 'm9', '/campaign/places'],
  ])('opens %s', async (_case, { kind }, placeMap, path) => {
    const { router } = await openPin({
      placeMaps: placeMap ? { lantern: placeMap } : {},
      detail: { map: { ...world, kind } },
    });

    act(() => props().onDoubleClick({ kind: 'pin', id: 'e1' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(path));
  });

  it.each([
    ['is gone', { entities: [] }],
    [
      'is in the Trash',
      { entities: [placeBuilder({ id: 'lantern', deletedAt: '2026-01-01T00:00:00Z' })] },
    ],
  ])('shows an error when the target %s', async (_case, seed) => {
    useToastStore.setState({ toasts: [] });
    const { router } = await renderMap({ ...seed, detail: { pins: [pin] } });

    act(() => props().onDoubleClick({ kind: 'pin', id: 'e1' }));

    await waitFor(() => expect(useToastStore.getState().toasts[0]?.tone).toBe('error'));
    expect(router.state.location.pathname).toBe('/campaign/map/m1');
  });

  it('opens the map of a plain pin linked to a map', async () => {
    const { router } = await renderMap({
      detail: { pins: [pinBuilder({ id: 'e2', targetMapId: 'm2' })] },
    });

    act(() => props().onDoubleClick({ kind: 'pin', id: 'e2' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign/map/m2'));
  });

  it('opens the sheet of a linked entity that is not a place', async () => {
    const { router } = await renderMap({
      entities: [npcBuilder({ id: 'maren', name: 'Maren' })],
      detail: { pins: [pinBuilder({ id: 'e3', targetEntityId: 'maren' })] },
    });

    act(() => props().onDoubleClick({ kind: 'pin', id: 'e3' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign/npcs'));
  });
});

describe('add unit', () => {
  const goblin = npcBuilder({ name: 'Goblin' });
  const keg = itemBuilder({ name: 'Powder keg' });

  it('places a token at the snapped centre of the view and stays open', async () => {
    await renderMap({ entities: [goblin, keg] });

    click('Add unit');
    fireEvent.click(await screen.findByRole('button', { name: /Goblin/ }));

    await waitFor(() =>
      expect(commands.addToken).toHaveBeenCalledWith('m1', {
        entityId: goblin.id,
        label: null,
        x: 1025,
        y: 525,
        size: 1,
        alignment: 'neutral',
        hidden: false,
      }),
    );
    expect(screen.getByRole('dialog', { name: 'Add unit' })).toBeInTheDocument();
  });

  it('confirms the placed unit in the dialog and closes with a single Esc', async () => {
    await renderMap({ entities: [goblin, keg] });
    click('Add unit');
    fireEvent.click(await screen.findByRole('button', { name: /Goblin/ }));

    const dialog = screen.getByRole('dialog', { name: 'Add unit' });
    expect(await within(dialog).findByRole('status')).toHaveTextContent('Added Goblin');

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Add unit' })).not.toBeInTheDocument(),
    );
  });

  it.each([
    ['Items', 'Powder keg', 'Goblin'],
    ['NPCs', 'Goblin', 'Powder keg'],
  ])('the %s filter keeps %s and hides %s', async (filter, shown, hidden) => {
    await renderMap({ entities: [goblin, keg] });
    click('Add unit');
    await screen.findByRole('button', { name: /Goblin/ });

    click(filter);

    expect(screen.getByRole('button', { name: new RegExp(shown) })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: new RegExp(hidden) })).toBeNull();
  });

  it('searches by name and says when nothing matches', async () => {
    await renderMap({ entities: [goblin, keg] });
    click('Add unit');
    await screen.findByRole('button', { name: /Goblin/ });

    type('Search units', 'zzz');

    expect(screen.getByText('No units found.')).toBeInTheDocument();
  });

  it('creates an NPC on the fly and puts it on the map', async () => {
    await renderMap();
    click('Add unit');

    click('Create NPC');
    type(/^Name/, 'Maelis Thorne');
    click('Save');

    await waitFor(() =>
      expect(commands.addToken).toHaveBeenCalledWith(
        'm1',
        expect.objectContaining({ entityId: expect.any(String), size: 1 }),
      ),
    );
    expect(vi.mocked(commands.createEntity).mock.lastCall?.[0]).toMatchObject({
      type: 'npc',
      name: 'Maelis Thorne',
    });
  });
});

describe('pins', () => {
  it('adds a pin where the map was clicked and opens its editor', async () => {
    await renderMap();
    click('Pin');

    act(() => props().onBackgroundClick({ x: 30, y: 40 }));

    const dialog = await screen.findByRole('dialog', { name: 'Pin' });
    await waitFor(() =>
      expect(commands.addPin).toHaveBeenCalledWith(
        'm1',
        expect.objectContaining({ kind: 'pin', x: 30, y: 40, color: 'blue', icon: null, scale: 1 }),
      ),
    );
    expect(within(dialog).getByLabelText('Label')).toBeInTheDocument();
    expect(props().tool).toBe('select');
  });

  it('saves the edited pin once, when its editor closes', async () => {
    const pin = pinBuilder({ id: 'p1', x: 10, y: 20 });
    await renderMap({ detail: { pins: [pin] }, entities: [] });
    act(() => props().onSelect({ kind: 'pin', id: 'p1' }));
    await screen.findByRole('dialog', { name: 'Pin' });

    type('Label', 'Collapsed tunnel');
    fireEvent.click(screen.getByRole('radio', { name: 'Rose' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Castle' }));
    type('Description', 'Rubble blocks the way.\nGo around.');
    click('Map');
    await screen.findByRole('option', { name: 'Port Hallow' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Map' }), { target: { value: 'm2' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Hidden from players' }));
    expect(commands.updatePin).not.toHaveBeenCalled();
    closePopover('Pin');

    await waitFor(() => expect(commands.updatePin).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(commands.updatePin).toHaveBeenCalledWith('p1', {
        kind: 'pin',
        x: 10,
        y: 20,
        scale: 1,
        color: 'rose',
        icon: 'castle',
        hidden: true,
        label: 'Collapsed tunnel',
        body: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Rubble blocks the way.' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'Go around.' }] },
          ],
        },
        targetEntityId: null,
        targetMapId: 'm2',
      }),
    );
  });

  it('links a pin to an entity found by search', async () => {
    const lanny = npcBuilder({ name: 'Old Lanny' });
    vi.mocked(commands.searchEntities).mockResolvedValue([
      { id: lanny.id, type: 'npc', name: 'Old Lanny', imageAssetId: null, snippet: '' },
    ]);
    await renderMap({ detail: { pins: [pinBuilder({ id: 'p1' })] }, entities: [lanny] });
    act(() => props().onSelect({ kind: 'pin', id: 'p1' }));
    await screen.findByRole('dialog', { name: 'Pin' });

    click('Entity');
    type('Search entities', 'lan');
    fireEvent.click(await screen.findByRole('button', { name: 'Old Lanny' }));
    closePopover('Pin');

    await waitFor(() =>
      expect(commands.updatePin).toHaveBeenCalledWith(
        'p1',
        expect.objectContaining({ targetEntityId: lanny.id, targetMapId: null }),
      ),
    );
  });

  it('does not save a pin that was not edited', async () => {
    await renderMap({ detail: { pins: [pinBuilder({ id: 'p1' })] } });
    act(() => props().onSelect({ kind: 'pin', id: 'p1' }));
    await screen.findByRole('dialog', { name: 'Pin' });

    closePopover('Pin');

    expect(commands.updatePin).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Pin' })).toBeNull();
  });

  it('deletes a pin from its editor', async () => {
    await renderMap({ detail: { pins: [pinBuilder({ id: 'p1' })] } });
    act(() => props().onSelect({ kind: 'pin', id: 'p1' }));
    await screen.findByRole('dialog', { name: 'Pin' });

    click('Delete');

    await waitFor(() => expect(commands.removePin).toHaveBeenCalledWith('p1'));
    expect(commands.updatePin).not.toHaveBeenCalled();
  });
});

describe('map links', () => {
  async function addLink() {
    await renderMap();
    click('Map link');
    act(() => props().onBackgroundClick({ x: 5, y: 6 }));
    await screen.findByRole('dialog', { name: 'Map link' });
    await screen.findByRole('option', { name: 'Port Hallow' });
  }

  it('adds a door link with the target select ready', async () => {
    await addLink();

    await waitFor(() =>
      expect(commands.addPin).toHaveBeenCalledWith(
        'm1',
        expect.objectContaining({ kind: 'link', icon: 'door', scale: 1 }),
      ),
    );
    expect(screen.getByRole('combobox', { name: 'Leads to' })).toBeInTheDocument();
  });

  it('removes a new link that was closed without a target', async () => {
    await addLink();

    closePopover('Map link');

    await waitFor(() => expect(commands.removePin).toHaveBeenCalledWith('new-pin'));
    expect(commands.updatePin).not.toHaveBeenCalled();
  });

  it('keeps a new link without a target when only the window closes', async () => {
    await addLink();

    await saveAllPending(queryClient);

    expect(commands.removePin).not.toHaveBeenCalled();
  });

  it('saves the target, icon, size and visibility', async () => {
    await addLink();

    fireEvent.change(screen.getByRole('combobox', { name: 'Leads to' }), {
      target: { value: 'm2' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Stairs' }));
    fireEvent.change(screen.getByLabelText('Size'), { target: { value: '2' } });
    closePopover('Map link');

    expect(commands.removePin).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(commands.updatePin).toHaveBeenCalledWith(
        'new-pin',
        expect.objectContaining({
          kind: 'link',
          targetMapId: 'm2',
          icon: 'stairs',
          scale: 2,
          hidden: false,
        }),
      ),
    );
  });
});

describe('text areas', () => {
  it('draws an area, then saves its description', async () => {
    await renderMap();
    click('Text area');

    act(() => props().onAreaDrawn({ x: 1, y: 2, w: 30, h: 40 }));
    await screen.findByRole('dialog', { name: 'Text area' });
    type('Description', 'Difficult terrain');
    closePopover('Text area');

    await waitFor(() =>
      expect(commands.addArea).toHaveBeenCalledWith('m1', { rect: { x: 1, y: 2, w: 30, h: 40 } }),
    );
    await waitFor(() =>
      expect(commands.updateArea).toHaveBeenCalledWith('new-area', {
        rect: { x: 1, y: 2, w: 30, h: 40 },
        body: 'Difficult terrain',
      }),
    );
  });

  it('keeps the description when the area is resized', async () => {
    const area = areaBuilder({ id: 'a1', body: 'Deep water' });
    await renderMap({ detail: { areas: [area] } });

    act(() => props().onAreaResize('a1', { x: 0, y: 0, w: 200, h: 90 }));

    await waitFor(() =>
      expect(commands.updateArea).toHaveBeenCalledWith('a1', {
        rect: { x: 0, y: 0, w: 200, h: 90 },
        body: 'Deep water',
      }),
    );
  });

  it('saves an open, edited popover when the window is closing', async () => {
    await renderMap({ detail: { areas: [areaBuilder({ id: 'a1' })] } });
    act(() => props().onSelect({ kind: 'area', id: 'a1' }));
    await screen.findByRole('dialog', { name: 'Text area' });
    type('Description', 'Deep water');

    await saveAllPending(queryClient);

    expect(commands.updateArea).toHaveBeenCalledWith(
      'a1',
      expect.objectContaining({ body: 'Deep water' }),
    );
  });

  it('submits an edit again on popover close after the save on window close failed', async () => {
    await renderMap({ detail: { areas: [areaBuilder({ id: 'a1' })] } });
    vi.mocked(commands.updateArea).mockRejectedValueOnce({
      kind: 'internal',
      message: 'disk',
    } as never);
    act(() => props().onSelect({ kind: 'area', id: 'a1' }));
    await screen.findByRole('dialog', { name: 'Text area' });
    type('Description', 'Deep water');
    expect(await saveAllPending(queryClient)).toBe(false);
    expect(commands.updateArea).toHaveBeenCalledTimes(1);

    // The first Esc dismisses the error toast.
    closePopover('Text area');
    closePopover('Text area');

    await waitFor(() => expect(commands.updateArea).toHaveBeenCalledTimes(2));
    expect(commands.updateArea).toHaveBeenLastCalledWith(
      'a1',
      expect.objectContaining({ body: 'Deep water' }),
    );
  });

  it('deletes an area from its editor', async () => {
    await renderMap({ detail: { areas: [areaBuilder({ id: 'a1' })] } });
    act(() => props().onSelect({ kind: 'area', id: 'a1' }));
    await screen.findByRole('dialog', { name: 'Text area' });

    click('Delete');

    await waitFor(() => expect(commands.removeArea).toHaveBeenCalledWith('a1'));
  });
});

describe('tokens', () => {
  const goblin = npcBuilder({ name: 'Goblin' });
  const token = tokenBuilder({ id: 't1', entityId: goblin.id, label: null, x: 75, y: 125 });

  async function openToken() {
    const view = await renderMap({
      entities: [goblin],
      detail: { tokens: [token], entities: [summaryOf(goblin)] },
    });
    act(() => props().onSelect({ kind: 'token', id: 't1' }));
    await screen.findByRole('dialog', { name: 'Goblin' });
    return view;
  }

  it('saves label, size, alignment and visibility when closed', async () => {
    await openToken();

    type('Label', 'Boss');
    fireEvent.click(screen.getByRole('button', { name: '3×3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ally' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Hidden from players' }));
    closePopover('Goblin');

    await waitFor(() =>
      expect(commands.updateToken).toHaveBeenCalledWith('t1', {
        entityId: goblin.id,
        label: 'Boss',
        x: 75,
        y: 125,
        size: 3,
        alignment: 'ally',
        hidden: true,
      }),
    );
  });

  it('removes the token', async () => {
    await openToken();

    click('Remove');

    await waitFor(() => expect(commands.removeToken).toHaveBeenCalledWith('t1'));
  });

  it('opens the entity sheet', async () => {
    const { router } = await openToken();

    click('Open sheet');

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign/npcs'));
  });
});

describe('context menu', () => {
  const target = { kind: 'token', id: 't1' } as const;
  const detail = { tokens: [tokenBuilder({ id: 't1' })] };

  it('deletes the object under the click', async () => {
    await renderMap({ detail });

    act(() => props().onContextMenu(target, { x: 10, y: 10 }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));

    await waitFor(() => expect(commands.removeToken).toHaveBeenCalledWith('t1'));
  });

  it('opens the editor from Edit', async () => {
    await renderMap({ detail });

    act(() => props().onContextMenu(target, { x: 10, y: 10 }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));

    expect(await screen.findByRole('dialog', { name: 'Token' })).toBeInTheDocument();
    expect(canvas.handle.select).toHaveBeenCalledWith(target);
  });
});

describe('grid settings', () => {
  const openGrid = async (seed: Seed = {}) => {
    await renderMap(seed);
    click('Grid settings');
    return screen.findByRole('dialog', { name: 'Grid settings' });
  };

  it('previews changes live and saves them once when closed', async () => {
    await openGrid();

    click('Hex');
    type('Cell size (px)', '80');
    type('Offset X', '12');
    fireEvent.click(screen.getByRole('radio', { name: 'Teal' }));
    fireEvent.change(screen.getByLabelText('Opacity'), { target: { value: '60' } });

    expect(props().detail.map.grid).toMatchObject({ shape: 'hex', size: 80, offsetX: 12 });
    expect(commands.setMapGrid).not.toHaveBeenCalled();
    closePopover('Grid settings');

    await waitFor(() => expect(commands.setMapGrid).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(commands.setMapGrid).toHaveBeenCalledWith('m1', {
        shape: 'hex',
        size: 80,
        offsetX: 12,
        offsetY: 0,
        color: '#3fa7a3',
        opacity: 0.6,
        visible: true,
      }),
    );
    expect(props().detail.map.grid.shape).toBe('square');
  });

  it('submits the draft again on close after the save on window close failed', async () => {
    await openGrid();
    vi.mocked(commands.setMapGrid).mockRejectedValueOnce({
      kind: 'internal',
      message: 'disk',
    } as never);
    click('Hidden');
    expect(await saveAllPending(queryClient)).toBe(false);

    closePopover('Grid settings');
    closePopover('Grid settings');

    await waitFor(() => expect(commands.setMapGrid).toHaveBeenCalledTimes(2));
  });

  it('hides the grid without losing its shape', async () => {
    await openGrid();

    click('Hidden');
    closePopover('Grid settings');

    await waitFor(() =>
      expect(commands.setMapGrid).toHaveBeenCalledWith(
        'm1',
        expect.objectContaining({ shape: 'square', visible: false }),
      ),
    );
  });

  it('does not save an untouched grid', async () => {
    await openGrid();

    closePopover('Grid settings');

    expect(commands.setMapGrid).not.toHaveBeenCalled();
  });

  it('sets size and offset from two clicks on opposite corners of a cell', async () => {
    await openGrid();

    click('Calibrate with two clicks');
    expect(props().tool).toBe('calibrate');
    act(() => props().onBackgroundClick({ x: 112, y: 58 }));
    act(() => props().onBackgroundClick({ x: 162, y: 108 }));

    expect(props().tool).toBe('select');
    expect(screen.getByLabelText('Cell size (px)')).toHaveValue(50);
    expect(screen.getByLabelText('Offset X')).toHaveValue(12);
    expect(screen.getByLabelText('Offset Y')).toHaveValue(8);
  });

  it('stops calibrating on Cancel and keeps the grid popover', async () => {
    await openGrid();
    click('Calibrate with two clicks');

    click('Cancel');

    expect(props().tool).toBe('select');
    expect(screen.getByLabelText('Cell size (px)')).toBeInTheDocument();
  });
});

describe('panel below the map', () => {
  const place = summaryOf(itemBuilder({ id: 'place1', name: 'The Gullet' }));
  const panel: MapPanel_Serialize = {
    place: { ...place, type: 'place' },
    body: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Drowned caves.' }] }],
    },
    quests: [summaryOf(itemBuilder({ name: 'Debts in Saltmarket' }))],
    notes: [],
  };

  it('shows the place description and what links to it, with empty states', async () => {
    await renderMap({ panel });

    expect(await screen.findByText('Drowned caves.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Debts in Saltmarket' })).toBeInTheDocument();
    expect(screen.getByText('Nothing linked yet.')).toBeInTheDocument();
  });

  it('says when the place has no description', async () => {
    await renderMap();

    expect(await screen.findByText('No description yet.')).toBeInTheDocument();
  });

  it('opens the place from Edit place', async () => {
    const { router } = await renderMap({ panel });

    fireEvent.click(await screen.findByRole('button', { name: 'Edit place' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign/places'));
  });

  it('folds and unfolds, and remembers it', async () => {
    await renderMap({ panel });
    const toggle = await screen.findByRole('button', { name: /The Gullet/ });

    fireEvent.click(toggle);

    expect(screen.queryByText('Drowned caves.')).toBeNull();
    expect(useMapUiStore.getState().panelCollapsed).toBe(true);
  });
});

describe('combat maps', () => {
  const target = { kind: 'token', id: 't1' } as const;
  const combatDetail = (inInitiative = false) => ({
    map: mapBuilder({ id: 'm1', isCombat: true, width: 2000, height: 1000 }),
    tokens: [tokenBuilder({ id: 't1', inInitiative })],
  });
  const openMenu = async (name: string) => {
    act(() => props().onContextMenu(target, { x: 10, y: 10 }));
    fireEvent.click(await screen.findByRole('menuitem', { name }));
  };

  it.each([
    ['a regular map', { map: mapBuilder({ id: 'm1', isCombat: false }) }],
    ['the world map', { map: mapBuilder({ id: 'm1', isCombat: false, kind: 'world' as const }) }],
  ])('shows no initiative panel or battle notes on %s', async (_name, detail) => {
    await renderMap({ detail });

    expect(screen.queryByRole('complementary', { name: 'Initiative' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Battle notes' })).toBeNull();
  });

  it('shows the initiative panel and focuses the battle notes from the toolbar', async () => {
    await renderMap({ detail: combatDetail(), battleNotes: { m1: 'Hold the gate.' } });

    expect(screen.getByRole('complementary', { name: 'Initiative' })).toBeInTheDocument();
    const notes = await screen.findByRole('textbox', { name: 'Battle notes' });
    click('Battle notes');

    expect(notes).toHaveFocus();
  });

  it('adds a token to the initiative from its menu', async () => {
    await renderMap({ detail: combatDetail() });

    await openMenu('Add to initiative');

    await waitFor(() => expect(commands.addToInitiative).toHaveBeenCalledWith('m1', ['t1']));
  });

  it('removes a token from the initiative from its menu', async () => {
    await renderMap({ detail: combatDetail(true) });

    await openMenu('Remove from initiative');

    await waitFor(() => expect(commands.removeFromInitiative).toHaveBeenCalledWith('t1'));
  });

  it.each([
    ['the panel', true, ['t1']],
    ['the map', false, undefined],
  ])('dragging a token onto %s', async (_name, overPanel, added) => {
    await renderMap({ detail: combatDetail() });
    const panel = screen.getByRole('complementary', { name: 'Initiative' });
    vi.spyOn(document, 'elementFromPoint').mockReturnValue(overPanel ? panel : document.body);

    act(() => props().onDragOut?.(target, { x: 5, y: 5 }));

    if (added)
      await waitFor(() => expect(commands.addToInitiative).toHaveBeenCalledWith('m1', added));
    else expect(commands.addToInitiative).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('passes the active token to the canvas', async () => {
    await renderMap({
      detail: combatDetail(true),
      encounters: { m1: { round: 1, activeTokenId: 't1', combatants: [] } },
    });

    await waitFor(() => expect(props().activeTokenId).toBe('t1'));
  });

  it('opens the conditions of a token from its menu', async () => {
    await renderMap({ detail: combatDetail() });

    await openMenu('Conditions…');

    expect(await screen.findByRole('dialog', { name: 'Conditions of Goblin' })).toBeInTheDocument();
  });

  it('offers no combat entries on a regular map', async () => {
    await renderMap({ detail: { tokens: [tokenBuilder({ id: 't1' })] } });

    act(() => props().onContextMenu(target, { x: 10, y: 10 }));

    await screen.findByRole('menuitem', { name: 'Edit' });
    expect(screen.queryByRole('menuitem', { name: 'Add to initiative' })).toBeNull();
  });
});

describe('fog options', () => {
  beforeEach(() => {
    vi.mocked(commands.fogCoverAll).mockResolvedValue(null);
    vi.mocked(commands.fogRevealAll).mockResolvedValue(null);
  });

  it('shows no options until a fog tool is chosen', async () => {
    await renderMap();

    expect(screen.queryByRole('dialog', { name: 'Fog brush' })).not.toBeInTheDocument();
  });

  it('gives the canvas the brush size and mode chosen in the options', async () => {
    await renderMap();

    click('Fog brush');
    type('Brush size', '150');
    click('Cover');

    expect(props().fogBrush).toEqual({ mode: 'cover', radius: 150 });
  });

  it('offers no brush size for the rectangle', async () => {
    await renderMap();

    click('Fog rectangle');

    expect(screen.getByRole('dialog', { name: 'Fog rectangle' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Brush size')).not.toBeInTheDocument();
  });

  it.each([
    ['Cover all', 'fogCoverAll'],
    ['Reveal all', 'fogRevealAll'],
  ] as const)('%s asks first, then calls the core', async (label, command) => {
    await renderMap();
    click('Fog brush');

    click(label);
    expect(commands[command]).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: label }));

    await waitFor(() => expect(commands[command]).toHaveBeenCalledWith('m1'));
  });

  it('does nothing when the confirmation is cancelled', async () => {
    await renderMap();
    click('Fog brush');
    click('Cover all');

    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
    );

    expect(commands.fogCoverAll).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
