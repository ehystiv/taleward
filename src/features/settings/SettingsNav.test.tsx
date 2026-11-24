import { fireEvent, screen, within } from '@testing-library/react';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/api/webview', () => ({
  getCurrentWebview: () => ({ onDragDropEvent: () => Promise.resolve(() => {}) }),
}));

describe('settings navigation', () => {
  it('opens the Campaign page from the header Settings button', async () => {
    installFakeCore();
    const { router } = await renderWithProviders('/campaign');

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));

    expect(await screen.findByRole('heading', { name: 'Campaign' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/campaign/settings/campaign');
  });

  it('lists the settings pages in the sub-nav and marks the current one', async () => {
    installFakeCore();
    await renderWithProviders('/campaign/settings');

    const nav = await screen.findByRole('navigation', { name: 'Settings pages' });

    expect(within(nav).getAllByRole('link')).toHaveLength(4);
    expect(within(nav).getByRole('link', { name: 'Campaign' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
