import { open, save } from '@tauri-apps/plugin-dialog';

/** The dialog filters on the last extension, so a `.taleward-system.json` file matches `json`. */
const filters = (name: string) => [{ name, extensions: ['json'] }];

/** Asks which system file to import; null when cancelled. */
export async function pickSystemFile(title: string, filterName: string): Promise<string | null> {
  return open({ title, multiple: false, directory: false, filters: filters(filterName) });
}

/** Asks where to save a system; null when cancelled. */
export async function pickExportPath(id: string, filterName: string): Promise<string | null> {
  return save({ defaultPath: `${id}.taleward-system.json`, filters: filters(filterName) });
}
