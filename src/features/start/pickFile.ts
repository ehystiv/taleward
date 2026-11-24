import { open, save } from '@tauri-apps/plugin-dialog';

/** E2E builds read the answer from a window global: WebDriver cannot drive native dialogs. */
const e2eAnswer = () =>
  import.meta.env.VITE_E2E === '1' ? (window.__TALEWARD_E2E_PICK__ ?? null) : undefined;

const filters = (name: string, extension: string) => [{ name, extensions: [extension] }];

/** Asks for an existing file with the given extension; null when cancelled. */
export async function pickFile(
  title: string,
  filterName: string,
  extension: string,
): Promise<string | null> {
  const answer = e2eAnswer();
  if (answer !== undefined) return answer;
  return open({
    title,
    multiple: false,
    directory: false,
    filters: filters(filterName, extension),
  });
}

/** Asks where to save a file; null when cancelled. */
export async function pickSavePath(
  defaultPath: string,
  filterName: string,
  extension: string,
): Promise<string | null> {
  const answer = e2eAnswer();
  if (answer !== undefined) return answer;
  return save({ defaultPath, filters: filters(filterName, extension) });
}
