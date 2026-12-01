import { screen } from '@testing-library/react';
import type { GameSystem_Serialize } from '../bindings';
import { installFakeCore } from './fakeCore';
import { renderWithProviders } from './renderWithProviders';

/** Opens the editor of `system` (a library system); the caller mocks `../bindings` and the webview. */
export async function renderSystemEditorFor(system: GameSystem_Serialize) {
  const core = installFakeCore({ library: [system] });
  const view = await renderWithProviders(`/campaign/settings/systems/${system.id}`);
  await screen.findByRole('region', { name: 'System fields' });
  return { core, ...view };
}
