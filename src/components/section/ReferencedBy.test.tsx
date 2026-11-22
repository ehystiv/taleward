import { fireEvent, screen, within } from '@testing-library/react';
import type { Backlink_Serialize } from '../../bindings';
import { itemBuilder, placeBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const key = itemBuilder({ name: 'Tide key' });
const harbor = placeBuilder({ name: 'The Gullet' });

const link = (overrides: Partial<Backlink_Serialize>): Backlink_Serialize => ({
  id: harbor.id,
  type: 'place',
  name: harbor.name,
  imageAssetId: null,
  kind: 'mention',
  ...overrides,
});

async function openPanel(backlinks: Backlink_Serialize[]) {
  installFakeCore({ entities: [key, harbor], backlinks: { [key.id]: backlinks } });
  const view = await renderWithProviders('/campaign/items');
  fireEvent.click(await screen.findByRole('button', { name: 'Tide key' }));
  const sheet = await screen.findByRole('dialog', { name: 'Tide key' });
  const panel = await within(sheet).findByRole('region', { name: 'Referenced by' });
  return { ...view, panel };
}

describe('Referenced by panel', () => {
  it.each([
    ['mention', 'mention'],
    ['has_item', 'gear'],
    ['has_spell', 'spell'],
    ['something_else', 'link'],
  ])('labels a %s link as "%s"', async (kind, label) => {
    const { panel } = await openPanel([link({ kind })]);

    expect(within(panel).getByText(label)).toBeInTheDocument();
  });

  it('shows a source linking by two kinds as one row with both labels', async () => {
    const { panel } = await openPanel([link({ kind: 'mention' }), link({ kind: 'has_item' })]);

    const rows = within(panel).getAllByRole('listitem');

    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('mention · gear');
  });

  it('opens the source in its section when its name is clicked', async () => {
    const { panel, router } = await openPanel([link({})]);

    fireEvent.click(within(panel).getByRole('button', { name: 'The Gullet' }));

    expect(await screen.findByRole('dialog', { name: 'The Gullet' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/campaign/places');
  });

  it('shows the name of a source without a screen as plain text', async () => {
    const { panel } = await openPanel([link({ id: 'q1', type: 'journal', name: 'Debts' })]);

    expect(within(panel).getByText('Debts')).toBeInTheDocument();
    expect(within(panel).queryByRole('button')).not.toBeInTheDocument();
  });

  it('explains how to link when nothing references the entity', async () => {
    const { panel } = await openPanel([]);

    expect(within(panel).getByText(/Nothing links here yet/)).toBeInTheDocument();
    expect(within(panel).queryByRole('list')).not.toBeInTheDocument();
  });
});
