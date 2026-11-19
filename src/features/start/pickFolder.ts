import { open } from '@tauri-apps/plugin-dialog';

declare global {
  interface Window {
    __TALEWARD_E2E_PICK__?: string;
  }
}

/** Asks for a folder. E2E builds read the answer from a window global: WebDriver cannot drive native dialogs. */
export async function pickFolder(title?: string): Promise<string | null> {
  if (import.meta.env.VITE_E2E === '1') return window.__TALEWARD_E2E_PICK__ ?? null;
  return open({ directory: true, title });
}
