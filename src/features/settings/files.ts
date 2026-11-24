import { pickFile, pickSavePath } from '../start/pickFile';

/** The dialog filters on the last extension, so a `.taleward-system.json` file matches `json`. */
const EXTENSION = 'json';

/** Asks which system file to import; null when cancelled. */
export function pickSystemFile(title: string, filterName: string): Promise<string | null> {
  return pickFile(title, filterName, EXTENSION);
}

/** Asks where to save a system; null when cancelled. */
export function pickExportPath(id: string, filterName: string): Promise<string | null> {
  return pickSavePath(`${id}.taleward-system.json`, filterName, EXTENSION);
}
