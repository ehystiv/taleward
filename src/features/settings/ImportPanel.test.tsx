import { screen } from '@testing-library/react';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ onDragDropEvent: () => Promise.resolve(() => {}) }),
}));

describe('import panel', () => {
  it('names format version 3 and says older files are upgraded', async () => {
    installFakeCore();
    await renderWithProviders('/campaign/settings/systems');

    const hint = await screen.findByText(/Format version 3/);

    expect(hint).toHaveTextContent('files in versions 1 and 2 are upgraded on import');
  });
});
