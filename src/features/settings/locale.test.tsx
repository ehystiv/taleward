import { fireEvent, screen, waitFor } from '@testing-library/react';
import { createQueryClient } from '../../app/queryClient';
import { useLocaleStore } from '../../app/locale-store';
import { commands } from '../../bindings';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { useToastStore } from '../../components/toast-store';
import { renderWithQuery } from '../../test/renderWithQuery';
import { loadSavedLocale } from './locale';

vi.mock('../../bindings');

describe('loadSavedLocale', () => {
  beforeEach(() => useLocaleStore.getState().setLocale('en'));
  afterEach(() => useLocaleStore.getState().setLocale('en'));

  it('applies the saved language over the detected one', async () => {
    vi.mocked(commands.appSettings).mockResolvedValue({ locale: 'it' });

    await loadSavedLocale(createQueryClient());

    expect(useLocaleStore.getState().locale).toBe('it');
  });

  it.each([
    ['nothing is saved', () => Promise.resolve({ locale: null })],
    ['the settings cannot be read', () => Promise.reject({ kind: 'Io', detail: 'gone' })],
  ])('keeps the detected language when %s', async (_name, settings) => {
    vi.mocked(commands.appSettings).mockImplementation(settings);

    await loadSavedLocale(createQueryClient());

    expect(useLocaleStore.getState().locale).toBe('en');
  });
});

describe('language switch', () => {
  beforeEach(() => useToastStore.setState({ toasts: [] }));
  afterEach(() => useLocaleStore.getState().setLocale('en'));

  it('applies the language at once and remembers it', async () => {
    vi.mocked(commands.setLocale).mockResolvedValue(null);
    renderWithQuery(<LanguageSwitch />);

    fireEvent.click(screen.getByRole('button', { name: 'Italiano' }));

    expect(useLocaleStore.getState().locale).toBe('it');
    await waitFor(() => expect(commands.setLocale).toHaveBeenCalledWith('it'));
  });

  it('keeps the language but reports it when it cannot be remembered', async () => {
    vi.mocked(commands.setLocale).mockRejectedValue({ kind: 'Io', detail: 'read-only' });
    renderWithQuery(<LanguageSwitch />);

    fireEvent.click(screen.getByRole('button', { name: 'Italiano' }));

    // The message is already in the new language.
    await waitFor(() =>
      expect(useToastStore.getState().toasts.map((t) => t.text)).toEqual([
        'Qualcosa è andato storto: read-only',
      ]),
    );
    expect(useLocaleStore.getState().locale).toBe('it');
  });
});
