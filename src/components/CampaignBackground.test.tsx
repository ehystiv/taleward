import { screen } from '@testing-library/react';
import { assetBuilder } from '../test/builders';
import { campaignFixture } from '../test/fixtures';
import { installFakeCore } from '../test/fakeCore';
import { renderWithProviders } from '../test/renderWithProviders';

vi.mock('../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const background = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[style*="background-image"]');

async function renderShell(backgroundAssetId: string | null) {
  installFakeCore({
    assets: [assetBuilder({ id: 'a1' })],
    campaign: { ...campaignFixture, backgroundAssetId },
  });
  const view = await renderWithProviders('/campaign/settings');
  await screen.findByRole('heading', { name: 'Campaign' });
  return view;
}

describe('CampaignBackground', () => {
  it('shows the image behind the shell, hidden from screen readers', async () => {
    const { container } = await renderShell('a1');

    const image = await vi.waitFor(() => {
      const found = background(container);
      expect(found).not.toBeNull();
      return found!;
    });

    expect(image.style.backgroundImage).toContain('asset://localhost//c/assets/a1.png');
    expect(image).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows nothing without a background', async () => {
    const { container } = await renderShell(null);

    expect(background(container)).toBeNull();
  });
});
