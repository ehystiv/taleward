import { useMemo, useState } from 'react';
import { useFlusher } from '../entities/autosave';
import type { Grid } from '../../bindings';
import { useSetMapGrid } from './api';
import { calibrateGrid } from './calibration';
import type { MapDetail, MapTool, WorldPoint } from './canvas/types';

/** Editing state of the grid popover: a live draft, two-click calibration and save on close. */
export function useGridEditor(detail: MapDetail, setTool: (tool: MapTool) => void) {
  const save = useSetMapGrid(detail.map.id);
  const [draft, setDraft] = useState<Grid | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const [firstClick, setFirstClick] = useState<WorldPoint | null>(null);

  const commit = () => {
    if (draft && JSON.stringify(draft) !== JSON.stringify(detail.map.grid)) save.mutate(draft);
  };
  useFlusher(commit);

  const stopCalibrating = () => {
    setCalibrating(false);
    setFirstClick(null);
    setTool('select');
  };

  return {
    draft,
    calibrating,
    /** The map with the draft grid applied, for a live preview. */
    previewDetail: useMemo(
      () => (draft ? { ...detail, map: { ...detail.map, grid: draft } } : detail),
      [detail, draft],
    ),
    open: () => setDraft(detail.map.grid),
    /** Saves the draft in one undo step when it differs from the stored grid. */
    close: () => {
      commit();
      setDraft(null);
      stopCalibrating();
    },
    change: (changes: Partial<Grid>) => setDraft((d) => d && { ...d, ...changes }),
    stopCalibration: stopCalibrating,
    startCalibration: () => {
      setCalibrating(true);
      setTool('calibrate');
    },
    /** Takes a click of the calibrate tool; the second one sets size and offset. */
    addCalibrationClick: (point: WorldPoint) => {
      if (!draft || !firstClick) return setFirstClick(point);
      const result = calibrateGrid(draft.shape, firstClick, point);
      if (!result) return setFirstClick(null);
      setDraft({ ...draft, ...result });
      stopCalibrating();
    },
  };
}

export type GridEditor = ReturnType<typeof useGridEditor>;
