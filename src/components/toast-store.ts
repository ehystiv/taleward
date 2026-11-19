import { create } from 'zustand';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'error';
}

interface ToastState {
  toasts: ToastMessage[];
  dismiss: (id: number) => void;
}

let nextId = 1;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

const push = (tone: ToastMessage['tone']) => (text: string) =>
  useToastStore.setState((s) => ({ toasts: [...s.toasts, { id: nextId++, text, tone }] }));

/** Shows an unobtrusive message from anywhere, including outside React. */
export const toast = { info: push('info'), error: push('error') };
