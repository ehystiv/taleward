import { useEffect, type RefObject } from 'react';
import { create } from 'zustand';
import type { MapCanvasHandle } from '../../maps/canvas/MapCanvas';
import type { Box } from '../../maps/canvas/types';

type VisibleRectStore = {
  /** Reads the open map's on-screen world rectangle; null when no map screen is open. */
  read: (() => Box | null) | null;
  setReader: (read: (() => Box | null) | null) => void;
};

/** Lets the header's Player Window menu read the camera of the map screen below it. */
export const useVisibleRectStore = create<VisibleRectStore>((set) => ({
  read: null,
  setReader: (read) => set({ read }),
}));

/** Called by the map screen: publishes its canvas while it is mounted. */
export function usePublishVisibleRect(canvas: RefObject<MapCanvasHandle | null>) {
  const setReader = useVisibleRectStore((s) => s.setReader);
  useEffect(() => {
    setReader(() => canvas.current?.visibleRect() ?? null);
    return () => setReader(null);
  }, [canvas, setReader]);
}
