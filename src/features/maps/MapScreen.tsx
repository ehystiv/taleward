import { useLingui } from '@lingui/react/macro';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronRight, Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ErrorAlert } from '../../components/ErrorAlert';
import { iconButton } from '../../components/styles';
import { toast } from '../../components/toast-store';
import {
  useAddArea,
  useAddPin,
  useAddToken,
  useFogFill,
  useMap,
  useMapChanges,
  useRemoveArea,
  useRemovePin,
  useRemoveToken,
  useUpdateArea,
} from './api';
import { AddUnitDialog } from './AddUnitDialog';
import { AreaPopover } from './AreaPopover';
import {
  useAddToInitiative,
  useEncounter,
  useRemoveFromInitiative,
  useSetTokenConditions,
} from './combat/api';
import { BattleNotes } from './combat/BattleNotes';
import { ConditionsPicker } from './combat/ConditionsPicker';
import { InitiativePanel } from './combat/InitiativePanel';
import { cellCenter, gridSpec } from './canvas/grid';
import { MapCanvas, type MapCanvasHandle } from './canvas/MapCanvas';
import type { Box, FogBrush, MapDetail, MapTarget, MapTool, WorldPoint } from './canvas/types';
import { LinkPopover } from './LinkPopover';
import { MapPanel } from './MapPanel';
import { MapToolbar } from './MapToolbar';
import { useMapUiStore } from './mapUiStore';
import { ObjectMenu } from './ObjectMenu';
import { PinPopover } from './PinPopover';
import { TokenPopover } from './TokenPopover';
import { useCampaignSystem } from '../npcs/api';
import { boxToken } from '../npcs/boxColors';
import { isNotFound } from '../campaign/errors';
import { useFolders } from '../entities/folders';
import { useGridEditor } from './useGridEditor';
import { useMapShortcuts } from './useMapShortcuts';
import { useOpenPin } from './useOpenPin';
import { usePublishVisibleRect } from '../player/gm/visibleRect';

const ZOOM_STEP = 1.25;

type Menu = { target: MapTarget; at: { x: number; y: number } };
type ConditionsAt = { tokenId: string; at: { x: number; y: number } };

export function MapScreen({ mapId }: { mapId: string }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { data: detail, error } = useMap(mapId);
  const gone = isNotFound(error);
  useMapChanges();
  // The map can vanish under the screen, e.g. by undoing its creation.
  useEffect(() => {
    if (!gone) return;
    toast.info(t`This map no longer exists.`);
    void navigate({ to: '/campaign/map', replace: true });
  }, [gone, navigate, t]);
  if (error && !gone) return <ErrorAlert error={error} />;
  return detail && <MapView key={mapId} detail={detail} />;
}

function MapView({ detail }: { detail: MapDetail }) {
  const { t } = useLingui();
  const openPin = useOpenPin(detail.map.kind === 'world');
  const mapId = detail.map.id;
  const folders = useFolders('map').data ?? [];
  const canvas = useRef<MapCanvasHandle>(null);
  usePublishVisibleRect(canvas);
  const frame = useRef<HTMLDivElement>(null);
  const notes = useRef<HTMLTextAreaElement>(null);
  const [tool, setTool] = useState<MapTool>('select');
  const [fog, setFog] = useState<FogBrush>({ mode: 'reveal', radius: 80 });
  const [unitOpen, setUnitOpen] = useState(false);
  // Shown inside the Add unit dialog: a toast would take the first Esc away from the dialog.
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  // The object whose popover is open, and the right-click menu.
  const [editing, setEditing] = useState<MapTarget | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [conditionsAt, setConditionsAt] = useState<ConditionsAt | null>(null);
  const { panelCollapsed, togglePanel } = useMapUiStore();
  const isCombat = detail.map.isCombat;

  const addToken = useAddToken(mapId);
  const addPin = useAddPin(mapId);
  const addArea = useAddArea(mapId);
  const updateArea = useUpdateArea();
  const removeToken = useRemoveToken();
  const removePin = useRemovePin();
  const removeArea = useRemoveArea();
  const addToInitiative = useAddToInitiative(mapId);
  const removeFromInitiative = useRemoveFromInitiative();
  const setConditions = useSetTokenConditions();
  const fillFog = useFogFill(mapId);
  const grid = useGridEditor(detail, setTool);
  const activeTokenId = useEncounter(mapId).data?.activeTokenId ?? null;
  const systemConditions = useCampaignSystem().data?.conditions;
  const conditionColors = useMemo(
    () => new Map((systemConditions ?? []).map((c) => [c.key, boxToken(c.color)])),
    [systemConditions],
  );

  // Esc closes popovers on its own (Radix); it also drops back to the Select tool.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) =>
      e.key === 'Escape' && !e.defaultPrevented && setTool('select');
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const shown = grid.previewDetail;

  const crumbs: string[] = [];
  for (let id = detail.map.folderId; id;) {
    const folder = folders.find((f) => f.id === id);
    if (!folder) break;
    crumbs.unshift(folder.name);
    id = folder.parentId;
  }

  const chooseTool = (next: MapTool) => {
    setEditing(null);
    setTool(next);
  };
  useMapShortcuts((action) => (action === 'add-unit' ? setUnitOpen(true) : chooseTool(action)));

  function placeUnit(entity: { id: string; name: string }) {
    const box = frame.current?.getBoundingClientRect();
    const centre = box
      ? canvas.current?.screenToWorld(box.left + box.width / 2, box.top + box.height / 2)
      : undefined;
    const at = cellCenter(gridSpec(detail.map.grid), centre ?? { x: 0, y: 0 });
    addToken.mutate(
      {
        entityId: entity.id,
        label: null,
        x: at.x,
        y: at.y,
        size: 1,
        alignment: 'neutral',
        hidden: false,
      },
      { onSuccess: () => setLastAdded(entity.name) },
    );
  }

  function onBackgroundClick(point: WorldPoint) {
    if (tool === 'calibrate') return grid.addCalibrationClick(point);
    if (tool !== 'pin' && tool !== 'link') return;
    const isLink = tool === 'link';
    addPin.mutate(
      {
        kind: isLink ? 'link' : 'pin',
        x: point.x,
        y: point.y,
        color: 'blue', // the first swatch
        icon: isLink ? 'door' : null,
        scale: 1,
        hidden: false,
      },
      {
        onSuccess: (created) => {
          setTool('select');
          setEditing({ kind: 'pin', id: created.id });
        },
      },
    );
  }

  function onAreaDrawn(rect: Box) {
    addArea.mutate(
      { rect },
      {
        onSuccess: (created) => {
          setTool('select');
          setEditing({ kind: 'area', id: created.id });
        },
      },
    );
  }

  const remove = ({ kind, id }: MapTarget) =>
    ({ token: removeToken, pin: removePin, area: removeArea })[kind].mutate(id);

  const pin = editing?.kind === 'pin' ? detail.pins.find((p) => p.id === editing.id) : undefined;
  const token =
    editing?.kind === 'token' ? detail.tokens.find((x) => x.id === editing.id) : undefined;
  const area = editing?.kind === 'area' ? detail.areas.find((a) => a.id === editing.id) : undefined;
  const menuToken =
    isCombat && menu?.target.kind === 'token'
      ? detail.tokens.find((x) => x.id === menu.target.id)
      : undefined;
  const menuCombat = menuToken && {
    inInitiative: menuToken.inInitiative,
    onToggleInitiative: () =>
      menuToken.inInitiative
        ? removeFromInitiative.mutate(menuToken.id)
        : addToInitiative.mutate([menuToken.id]),
    onConditions: () => menu && setConditionsAt({ tokenId: menuToken.id, at: menu.at }),
  };
  const conditionsToken = conditionsAt && detail.tokens.find((x) => x.id === conditionsAt.tokenId);
  const closePopover = () => {
    setEditing(null);
    canvas.current?.select(null);
  };

  return (
    <section aria-labelledby="map-title" className="flex flex-col gap-4">
      <nav
        aria-label={t`Breadcrumb`}
        className="flex flex-wrap items-center gap-2 text-text-secondary"
      >
        <Link to="/campaign/map">{t`Map Mode`}</Link>
        {crumbs.map((name, i) => (
          <span key={`${i}-${name}`} className="inline-flex items-center gap-2">
            <ChevronRight aria-hidden="true" size={14} />
            {name}
          </span>
        ))}
        <ChevronRight aria-hidden="true" size={14} />
        <h2 id="map-title" className="text-xl text-text">
          {detail.map.name}
        </h2>
      </nav>
      <div
        className={
          isCombat
            ? 'grid items-start gap-4 min-[900px]:grid-cols-[minmax(0,1fr)_19rem]'
            : 'contents'
        }
      >
        <div className="flex min-w-0 flex-col gap-4">
          <div
            ref={frame}
            className="relative h-[calc(100dvh-20rem)] min-h-96 overflow-hidden rounded-sm border border-border-faint bg-surface-deep"
          >
            <MapCanvas
              ref={canvas}
              detail={shown}
              activeTokenId={isCombat ? activeTokenId : null}
              conditionColors={conditionColors}
              onDragOut={(target, { x, y }) => {
                const overPanel = document
                  .elementFromPoint(x, y)
                  ?.closest('[data-initiative-drop]');
                if (isCombat && target.kind === 'token' && overPanel)
                  addToInitiative.mutate([target.id]);
              }}
              tool={tool}
              fogBrush={fog}
              onSelect={(target) => setEditing(target)}
              onContextMenu={(target, at) => setMenu({ target, at })}
              onBackgroundClick={onBackgroundClick}
              onDoubleClick={(target) => {
                const pin = target.kind === 'pin' && detail.pins.find((p) => p.id === target.id);
                if (pin) void openPin(pin);
              }}
              onAreaDrawn={onAreaDrawn}
              onAreaResize={(id, rect) => {
                const current = detail.areas.find((a) => a.id === id);
                updateArea.mutate({ id, input: { rect, body: current?.body ?? null } });
              }}
            />
            <MapToolbar
              tool={tool}
              onTool={chooseTool}
              grid={grid}
              fog={fog}
              onFog={setFog}
              onFogFill={(mode) => fillFog.mutate(mode)}
              unitOpen={unitOpen}
              onAddUnit={() => setUnitOpen(true)}
              onBattleNotes={isCombat ? () => notes.current?.focus() : undefined}
            />
            <div
              role="group"
              aria-label={t`Zoom`}
              className="absolute right-3 bottom-3 flex flex-col rounded-sm border border-border-subtle bg-surface-modal/90"
            >
              <button
                type="button"
                className={`${iconButton} size-9`}
                title={t`Zoom in`}
                aria-label={t`Zoom in`}
                onClick={() => canvas.current?.zoomBy(ZOOM_STEP)}
              >
                <ZoomIn size={18} />
              </button>
              <button
                type="button"
                className={`${iconButton} size-9`}
                title={t`Zoom out`}
                aria-label={t`Zoom out`}
                onClick={() => canvas.current?.zoomBy(1 / ZOOM_STEP)}
              >
                <ZoomOut size={18} />
              </button>
              <button
                type="button"
                className={`${iconButton} size-9`}
                title={t`Fit map to screen`}
                aria-label={t`Fit map to screen`}
                onClick={() => canvas.current?.fit()}
              >
                <Maximize size={18} />
              </button>
            </div>
          </div>
          {token && (
            <TokenPopover
              key={token.id}
              token={token}
              entity={detail.entities.find((e) => e.id === token.entityId)}
              canvas={canvas}
              onClose={closePopover}
            />
          )}
          {pin &&
            (pin.kind === 'link' ? (
              <LinkPopover key={pin.id} link={pin} canvas={canvas} onClose={closePopover} />
            ) : (
              <PinPopover key={pin.id} pin={pin} canvas={canvas} onClose={closePopover} />
            ))}
          {area && <AreaPopover key={area.id} area={area} canvas={canvas} onClose={closePopover} />}
          {menu && (
            <ObjectMenu
              at={menu.at}
              combat={menuCombat}
              onEdit={() => {
                canvas.current?.select(menu.target);
                setEditing(menu.target);
              }}
              onDelete={() => {
                remove(menu.target);
                if (editing?.id === menu.target.id) setEditing(null);
              }}
              onClose={() => setMenu(null)}
            />
          )}
          {conditionsAt && conditionsToken && (
            <ConditionsPicker
              defaultOpen
              name={
                conditionsToken.label ??
                detail.entities.find((e) => e.id === conditionsToken.entityId)?.name ??
                t`Token`
              }
              conditions={conditionsToken.conditions}
              onChange={(conditions) =>
                setConditions.mutate({ tokenId: conditionsAt.tokenId, conditions })
              }
              onClose={() => setConditionsAt(null)}
            >
              <span
                aria-hidden="true"
                className="fixed size-0"
                style={{ left: conditionsAt.at.x, top: conditionsAt.at.y }}
              />
            </ConditionsPicker>
          )}
          {unitOpen && (
            <AddUnitDialog
              onPlace={placeUnit}
              lastAdded={lastAdded}
              onClose={() => {
                setUnitOpen(false);
                setLastAdded(null);
              }}
            />
          )}
          <MapPanel mapId={mapId} collapsed={panelCollapsed} onToggle={togglePanel} />
          {isCombat && <BattleNotes mapId={mapId} textareaRef={notes} />}
        </div>
        {isCombat && <InitiativePanel mapId={mapId} tokens={detail.tokens} canvas={canvas} />}
      </div>
    </section>
  );
}
