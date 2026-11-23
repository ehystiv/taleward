import { create } from 'zustand';

interface MapUiState {
  /** Whether the panel under the map is folded; kept for the session. */
  panelCollapsed: boolean;
  togglePanel: () => void;
}

export const useMapUiStore = create<MapUiState>((set) => ({
  panelCollapsed: false,
  togglePanel: () => set((s) => ({ panelCollapsed: !s.panelCollapsed })),
}));
