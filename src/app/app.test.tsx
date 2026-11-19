import { i18n } from '@lingui/core';
import { fireEvent, screen, within } from '@testing-library/react';
import { renderWithProviders } from '../test/renderWithProviders';
import { sections } from './sections';

describe('campaign shell', () => {
  it('lists every section in the sidebar and marks the current route', async () => {
    await renderWithProviders('/campaign/npcs');
    const nav = screen.getByRole('navigation', { name: 'Sections' });

    expect(within(nav).getAllByRole('link')).toHaveLength(sections.length);
    expect(within(nav).getByRole('link', { name: 'NPCs' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Quests' })).not.toHaveAttribute('aria-current');
  });

  it.each(sections.map((s) => [s.to, i18n._(s.empty)] as const))(
    'renders the empty state of %s',
    async (path, emptyText) => {
      await renderWithProviders(path);

      expect(screen.getByText(emptyText)).toBeInTheDocument();
    },
  );

  it('translates visible labels when switching to Italian', async () => {
    await renderWithProviders('/campaign/quests');

    fireEvent.click(screen.getByRole('button', { name: 'Italiano' }));

    expect(screen.getByRole('link', { name: 'Missioni' })).toBeInTheDocument();
    expect(screen.getByText('Nessuna missione per ora.')).toBeInTheDocument();
  });

  it.each(['Open campaign', 'Settings'])('names the icon-only %s button', async (name) => {
    await renderWithProviders('/campaign');

    expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });

  it('shows the wordmark on the start page', async () => {
    await renderWithProviders('/');

    expect(screen.getByRole('heading', { name: 'Taleward' })).toBeInTheDocument();
  });
});
