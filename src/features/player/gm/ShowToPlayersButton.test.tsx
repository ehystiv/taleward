import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../../bindings';
import { itemBuilder } from '../../../test/builders';
import { installFakeCore } from '../../../test/fakeCore';
import { playerStatusBuilder } from '../../../test/playerBuilders';
import { renderWithProviders } from '../../../test/renderWithProviders';

vi.mock('../../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

async function openSheet(imageAssetId: string | null, imageShown = false) {
  installFakeCore({ entities: [itemBuilder({ name: 'Tide key', imageAssetId })] });
  vi.mocked(commands.playerStatus).mockResolvedValue(playerStatusBuilder({ imageShown }));
  await renderWithProviders('/campaign/items');
  fireEvent.click(await screen.findByRole('button', { name: 'Tide key' }));
  await screen.findByRole('dialog', { name: 'Tide key' });
}

describe('Show to players on an entity sheet', () => {
  it('sends the image with the entity name', async () => {
    await openSheet('a1');

    fireEvent.click(await screen.findByRole('button', { name: 'Show to players' }));

    await waitFor(() => expect(commands.playerShowImage).toHaveBeenCalledWith('a1', 'Tide key'));
  });

  it('offers to hide the image once one is shown', async () => {
    await openSheet('a1', true);

    fireEvent.click(await screen.findByRole('button', { name: 'Hide from players' }));

    await waitFor(() => expect(commands.playerHideImage).toHaveBeenCalled());
  });

  it('is absent when the entity has no image', async () => {
    await openSheet(null);

    expect(screen.queryByRole('button', { name: 'Show to players' })).not.toBeInTheDocument();
  });
});
