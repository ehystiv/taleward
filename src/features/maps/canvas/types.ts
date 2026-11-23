import type {
  FogMaskData,
  FogMode,
  FogOp,
  Area_Serialize as Area,
  EntitySummary_Serialize as EntitySummary,
  MapDetail_Serialize as MapDetail,
  Pin_Serialize as Pin,
  Token_Serialize as Token,
} from '../../../bindings';

import type { FogStrokeSink } from './fogStroke';

export type { Area, EntitySummary, MapDetail, Pin, Token };

/**
 * What the pointer does on the map; objects are only selectable and draggable with `select`.
 * `area` draws a rectangle; `fog-brush` and `fog-rect` cover or reveal fog; `pin`, `link`, `unit` and `calibrate` report clicks on the background.
 */
export type MapTool =
  'select' | 'pan' | 'unit' | 'pin' | 'link' | 'area' | 'calibrate' | 'fog-brush' | 'fog-rect';

/** A selectable object; links are pins whose `kind` is "link". */
export type MapTarget = { kind: 'token' | 'pin' | 'area'; id: string };

export type WorldPoint = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };

/** Camera state as persisted: world center and zoom. */
export type CameraState = { x: number; y: number; zoom: number };

/** What the fog tools do: cover or reveal, with a brush of `radius` map pixels. */
export type FogBrush = { mode: FogMode; radius: number };

/** The fog commands the scene sends to the core. */
export type FogSink = FogStrokeSink & { rect(rect: Box, mode: FogMode): void };

/** Callbacks the scene raises; the host forwards them to its own props. */
export type SceneCallbacks = {
  onSelect(target: MapTarget | null): void;
  onContextMenu(target: MapTarget, point: { x: number; y: number }): void;
  onBackgroundClick(point: WorldPoint): void;
  onDoubleClick(target: MapTarget): void;
  onAreaDrawn(rect: Box): void;
  onAreaResize(id: string, rect: Box): void;
  onMove(target: MapTarget, point: WorldPoint): void;
  /** A token was released outside the canvas; it is already back at its stored position. */
  onDragOut(target: MapTarget, clientPoint: { x: number; y: number }): void;
  onCameraChange(camera: CameraState): void;
  fog: FogSink;
};

/** What the React host drives; the PixiJS scene implements it. */
export interface MapSceneApi {
  setDetail(detail: MapDetail, images: ReadonlyMap<string, string>): void;
  setTool(tool: MapTool): void;
  select(target: MapTarget | null): void;
  /** Gold glow on the token whose turn it is. */
  setActiveToken(id: string | null): void;
  /** Condition key to CSS color (hex or `var(--token)`); keys not listed are drawn muted. */
  setConditionColors(colors: ReadonlyMap<string, string>): void;
  setFogBrush(brush: FogBrush): void;
  /** Replaces the whole fog (first load, undo and redo). */
  setFogMask(mask: FogMaskData): void;
  /** Paints one op of the core (`Reset` is handled by refetching the mask). */
  applyFog(op: FogOp): void;
  centerOn(x: number, y: number): void;
  fit(): void;
  zoomBy(factor: number): void;
  /** Client (window) coordinates to world and back. */
  toWorld(clientX: number, clientY: number): WorldPoint;
  toScreen(x: number, y: number): { x: number; y: number };
  /** The world rectangle currently on screen. */
  visibleRect(): Box;
  destroy(): void;
}
