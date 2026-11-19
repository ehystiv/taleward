import { open } from '@tauri-apps/plugin-dialog';
import { pickFolder } from './pickFolder';

vi.mock('@tauri-apps/plugin-dialog');

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.__TALEWARD_E2E_PICK__;
});

describe('pickFolder', () => {
  it('opens the native folder dialog in normal builds', async () => {
    vi.mocked(open).mockResolvedValue('/games');

    await expect(pickFolder('Pick')).resolves.toBe('/games');
    expect(open).toHaveBeenCalledWith({ directory: true, title: 'Pick' });
  });

  it.each([['/e2e/parent'], [undefined]])(
    'returns the E2E global %s in E2E builds',
    async (pick) => {
      vi.stubEnv('VITE_E2E', '1');
      window.__TALEWARD_E2E_PICK__ = pick;

      await expect(pickFolder()).resolves.toBe(pick ?? null);
      expect(open).not.toHaveBeenCalled();
    },
  );
});
