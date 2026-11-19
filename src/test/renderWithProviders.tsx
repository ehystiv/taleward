import { I18nProvider } from '@lingui/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { i18n } from '../app/i18n';
import { useLocaleStore } from '../app/locale-store';
import { createAppRouter } from '../app/router';

/** Renders the app at `path` with English active, and waits for the first route to load. */
export async function renderWithProviders(path: string) {
  useLocaleStore.getState().setLocale('en');
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  await router.load();
  const view = render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nProvider>,
  );
  return { ...view, router };
}
