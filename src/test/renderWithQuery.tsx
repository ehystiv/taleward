import { I18nProvider } from '@lingui/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { i18n } from '../app/i18n';
import { useLocaleStore } from '../app/locale-store';
import { createQueryClient } from '../app/queryClient';

/** Renders a component with i18n and a query client (no router), returning the client. */
export function renderWithQuery(ui: ReactNode) {
  useLocaleStore.getState().setLocale('en');
  const queryClient = createQueryClient();
  const view = render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </I18nProvider>,
  );
  return { ...view, queryClient };
}
