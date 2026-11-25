import { I18nProvider } from '@lingui/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { i18n } from './app/i18n';
import './app/locale-store';
import { CloseGuard } from './app/CloseGuard';
import { createQueryClient } from './app/queryClient';
import { createAppRouter } from './app/router';
import { loadSavedLocale } from './features/settings/locale';
import './styles/index.css';

const queryClient = createQueryClient();
const router = createAppRouter(queryClient);

async function start() {
  // The Player Window may not read app settings; it keeps the detected language.
  const isPlayer = window.location.pathname.startsWith('/player');
  if (!isPlayer) await loadSavedLocale(queryClient);
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
          {!isPlayer && <CloseGuard />}
        </QueryClientProvider>
      </I18nProvider>
    </StrictMode>,
  );
}

void start();
