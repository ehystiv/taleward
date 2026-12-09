import { create } from 'zustand';

export interface TrayPosition {
  x: number;
  y: number;
}

interface DiceState {
  open: boolean;
  /** Null until the tray is dragged; it then sits at its default corner. */
  position: TrayPosition | null;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  setPosition: (position: TrayPosition) => void;
}

export const useDiceStore = create<DiceState>((set) => ({
  open: false,
  position: null,
  setOpen: (open) => set({ open }),
  toggle: () => set((s) => ({ open: !s.open })),
  setPosition: (position) => set({ position }),
}));
