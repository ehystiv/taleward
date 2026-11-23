// Dev-only smoothness check (route /map-benchmark, absent from production builds): a scripted
// 10 s pan and zoom over a synthetic 8000x8000 map with 40 tokens; target is 55+ fps on average.
import { useLingui } from '@lingui/react/macro';
import { useEffect, useRef, useState } from 'react';
import { createMapScene } from '../scene';
import type { MapSceneApi } from '../types';
import { summarize, type FpsSummary } from './stats';
import { syntheticDetail, syntheticTiles, WORLD } from './synthetic';

const DURATION_MS = 10_000;
const TARGET_FPS = 55;

const zoomOf = (scene: MapSceneApi) => 100 / (scene.toWorld(100, 0).x - scene.toWorld(0, 0).x);

export default function MapBenchmark() {
  const { t } = useLingui();
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<MapSceneApi | null>(null);
  const [result, setResult] = useState<FpsSummary | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    void createMapScene(el, {
      detail: syntheticDetail(),
      images: new Map(),
      tool: 'select',
      tileSource: syntheticTiles,
      callbacks: {
        onSelect() {},
        onContextMenu() {},
        onBackgroundClick() {},
        onDoubleClick() {},
        onAreaDrawn() {},
        onAreaResize() {},
        onMove() {},
        onDragOut() {},
        onCameraChange() {},
        fog: {
          begin: () => Promise.resolve(''),
          add: () => Promise.resolve(),
          end: () => Promise.resolve(),
          rect() {},
        },
      },
    }).then((created) => {
      if (cancelled) created.destroy();
      else scene.current = created;
    });
    return () => {
      cancelled = true;
      scene.current?.destroy();
      scene.current = null;
    };
  }, []);

  const run = () => {
    const s = scene.current;
    if (!s || running) return;
    setRunning(true);
    setResult(null);
    s.fit();
    const frames: number[] = [];
    const start = performance.now();
    let last = start;
    const step = (now: number) => {
      frames.push(now - last);
      last = now;
      const p = (now - start) / DURATION_MS;
      const targetZoom = 0.15 * Math.exp(Math.log(10) * (0.5 - 0.5 * Math.cos(p * Math.PI * 6)));
      s.zoomBy(targetZoom / zoomOf(s));
      s.centerOn(
        WORLD / 2 + 2800 * Math.cos(p * Math.PI * 4),
        WORLD / 2 + 2800 * Math.sin(p * Math.PI * 6),
      );
      if (p < 1) return requestAnimationFrame(step);
      setResult(summarize(frames.slice(1)));
      setRunning(false);
    };
    requestAnimationFrame(step);
  };

  return (
    <div className="flex h-dvh flex-col bg-surface-deep text-text">
      <div className="flex items-center gap-4 p-3">
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="rounded-sm bg-gold-solid px-4 py-2 text-surface-deep"
        >
          {running ? t`Running…` : t`Run benchmark`}
        </button>
        {result && (
          <p role="status" className="font-mono">
            {t`Average ${result.average.toFixed(1)} fps, 1% low ${result.low1.toFixed(1)} fps`}
            {' · '}
            {result.average >= TARGET_FPS ? t`PASS` : t`FAIL`}
          </p>
        )}
      </div>
      <div ref={host} className="min-h-0 flex-1" />
    </div>
  );
}
