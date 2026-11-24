import { open, save } from '@tauri-apps/plugin-dialog';
import { pickFile, pickSavePath } from './pickFile';

vi.mock('@tauri-apps/plugin-dialog');

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.__TALEWARD_E2E_PICK__;
});

describe('file pickers', () => {
  it('opens the native open dialog filtered by extension', async () => {
    vi.mocked(open).mockResolvedValue('/a.zip');

    await expect(pickFile('Pick', 'Zip', 'zip')).resolves.toBe('/a.zip');
    expect(open).toHaveBeenCalledWith({
      title: 'Pick',
      multiple: false,
      directory: false,
      filters: [{ name: 'Zip', extensions: ['zip'] }],
    });
  });

  it('opens the native save dialog with a default path', async () => {
    vi.mocked(save).mockResolvedValue('/out.zip');

    await expect(pickSavePath('out.zip', 'Zip', 'zip')).resolves.toBe('/out.zip');
    expect(save).toHaveBeenCalledWith({
      defaultPath: 'out.zip',
      filters: [{ name: 'Zip', extensions: ['zip'] }],
    });
  });

  it.each([['/e2e/file'], [undefined]])('returns the E2E global %s in E2E builds', async (pick) => {
    vi.stubEnv('VITE_E2E', '1');
    window.__TALEWARD_E2E_PICK__ = pick;

    await expect(pickFile('Pick', 'Zip', 'zip')).resolves.toBe(pick ?? null);
    await expect(pickSavePath('a.zip', 'Zip', 'zip')).resolves.toBe(pick ?? null);
    expect(open).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});
