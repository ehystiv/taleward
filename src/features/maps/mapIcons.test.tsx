import { screen } from '@testing-library/react';
import { renderWithQuery } from '../../test/renderWithQuery';
import { IconPicker, mapIconSlugs } from './mapIcons';

describe('IconPicker', () => {
  it('draws a real path for every icon of the set', () => {
    renderWithQuery(<IconPicker value={null} onChange={vi.fn()} />);

    const icons = screen.getAllByRole('radio');
    expect(icons).toHaveLength(36);
    expect(mapIconSlugs).toHaveLength(36);
    for (const icon of icons) {
      expect(icon.querySelector('path')?.getAttribute('d')).toMatch(/^M/);
    }
  });
});
