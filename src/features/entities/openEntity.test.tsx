import { RouterContextProvider } from '@tanstack/react-router';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { EntityType } from '../../bindings';
import { noteBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';
import { useOpenEntity } from './useOpenEntity';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: () => Promise.resolve('/docs'),
  join: (...parts: string[]) => Promise.resolve(parts.join('/')),
}));

function Opener({ type }: { type: EntityType }) {
  const open = useOpenEntity();
  return (
    <button type="button" onClick={() => open({ id: 'e1', type })}>
      go
    </button>
  );
}

describe('opening an entity from anywhere', () => {
  it('opens the sheet named by the open param and clears the param', async () => {
    installFakeCore({ entities: [noteBuilder({ id: 'n1', name: 'Harbor rumors' })] });
    const { router } = await renderWithProviders('/campaign/notes?open=n1');

    expect(await screen.findByRole('dialog', { name: 'Harbor rumors' })).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(screen.getByRole('dialog', { name: 'Harbor rumors' })).toBeInTheDocument();
  });

  it.each<[EntityType, string]>([
    ['note', '/campaign/notes'],
    ['npc', '/campaign/npcs'],
    ['place', '/campaign/places'],
    ['rule', '/campaign/rules'],
    ['item', '/campaign/items'],
    ['spell', '/campaign/spells'],
    ['faction', '/campaign/factions'],
  ])('navigates a %s to %s with ?open', async (type, path) => {
    installFakeCore({ entities: [noteBuilder({ id: 'e1', type, name: 'Target' })] });
    const { router } = await renderWithProviders('/campaign');
    render(
      <RouterContextProvider router={router}>
        <Opener type={type} />
      </RouterContextProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'go' }));

    expect(await screen.findByRole('dialog', { name: 'Target' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(path);
  });

  it.each<EntityType>(['quest', 'journal'])(
    'stays put for a %s, which has no screen yet',
    async (type) => {
      installFakeCore();
      const { router } = await renderWithProviders('/campaign');
      render(
        <RouterContextProvider router={router}>
          <Opener type={type} />
        </RouterContextProvider>,
      );

      fireEvent.click(screen.getByRole('button', { name: 'go' }));

      expect(router.state.location.pathname).toBe('/campaign');
    },
  );
});
