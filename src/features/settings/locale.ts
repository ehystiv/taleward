import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { commands } from '../../bindings';
import type { Locale } from '../../app/i18n';
import { useLocaleStore } from '../../app/locale-store';
import { useCoreMutation } from '../entities/api';

const appSettingsQuery = queryOptions({
  queryKey: ['app-settings'],
  queryFn: () => commands.appSettings(),
});

/** Applies the language saved by the app, if any; without one (or on failure) the detected one stays. */
export async function loadSavedLocale(queryClient: QueryClient) {
  const saved = await queryClient.fetchQuery(appSettingsQuery).then(
    (settings) => settings.locale,
    () => null,
  );
  if (saved) useLocaleStore.getState().setLocale(saved);
}

/** Switches the language at once and remembers it for the next start. */
export function useChangeLocale() {
  const save = useCoreMutation((locale: Locale) => commands.setLocale(locale), []);
  return (locale: Locale) => {
    useLocaleStore.getState().setLocale(locale);
    save.mutate(locale);
  };
}
