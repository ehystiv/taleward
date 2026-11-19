import { open } from '@tauri-apps/plugin-dialog';

declare global {
  interface Window {
    __TALEWARD_E2E_PICK_FILES__?: string[];
  }
}

const filters = [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }];

/** Asks for image files; empty when cancelled. E2E builds read a window global: WebDriver cannot drive native dialogs. */
export async function pickImages(multiple: boolean): Promise<string[]> {
  if (import.meta.env.VITE_E2E === '1') return window.__TALEWARD_E2E_PICK_FILES__ ?? [];
  const picked = await open({ multiple, filters });
  if (picked === null) return [];
  return Array.isArray(picked) ? picked : [picked];
}
