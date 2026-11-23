import { I18nProvider } from '@lingui/react';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { i18n } from '../../app/i18n';
import { useLocaleStore } from '../../app/locale-store';
import { useWeatherOptions } from './weather';

const wrapper = ({ children }: { children: ReactNode }) => (
  <I18nProvider i18n={i18n}>{children}</I18nProvider>
);

describe('useWeatherOptions', () => {
  beforeEach(() => useLocaleStore.getState().setLocale('en'));

  it('lists the presets in display order', () => {
    const { result } = renderHook(() => useWeatherOptions(), { wrapper });

    expect(result.current.options.map((o) => o.kind)).toEqual([
      'none',
      'clear',
      'cloudy',
      'rain',
      'storm',
      'fog',
      'snow',
      'wind',
    ]);
  });

  it.each([
    ['none', 'None'],
    ['storm', 'Storm'],
    ['wind', 'Wind'],
  ] as const)('finds %s by kind with its label', (kind, label) => {
    const { result } = renderHook(() => useWeatherOptions(), { wrapper });

    expect(result.current.byKind(kind).label).toBe(label);
  });

  it('translates labels', () => {
    useLocaleStore.getState().setLocale('it');
    const { result } = renderHook(() => useWeatherOptions(), { wrapper });

    expect(result.current.byKind('rain').label).toBe('Pioggia');
  });
});
