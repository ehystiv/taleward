import { open } from '@tauri-apps/plugin-dialog';
import { pickImages } from './pickImages';

vi.mock('@tauri-apps/plugin-dialog');

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.__TALEWARD_E2E_PICK_FILES__;
});

describe('pickImages', () => {
  it.each<[string, string | string[] | null, string[]]>([
    ['a single path', '/a.png', ['/a.png']],
    ['several paths', ['/a.png', '/b.png'], ['/a.png', '/b.png']],
    ['a cancelled dialog', null, []],
  ])('returns %s from the native dialog in normal builds', async (_name, picked, expected) => {
    vi.mocked(open).mockResolvedValue(picked as never);

    await expect(pickImages(true)).resolves.toEqual(expected);
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ multiple: true }));
  });

  it.each([[['/e2e/a.png']], [undefined]])(
    'returns the E2E global %j in E2E builds',
    async (files) => {
      vi.stubEnv('VITE_E2E', '1');
      window.__TALEWARD_E2E_PICK_FILES__ = files;

      await expect(pickImages(false)).resolves.toEqual(files ?? []);
      expect(open).not.toHaveBeenCalled();
    },
  );
});
