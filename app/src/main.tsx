import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { I18nProvider } from './lib/i18n';
import { initCapacitorBridge } from './native/capacitor-bridge';

if (import.meta.env.PROD) {
  void import('virtual:pwa-register').then(({ registerSW }) => {
    registerSW({ immediate: true });
  });
  const dsn = (import.meta as any).env?.VITE_SENTRY_DSN as string | undefined;
  if (dsn) {
    void import('@sentry/react').then((Sentry) => {
      Sentry.init({
        dsn,
        environment: (import.meta as any).env?.MODE ?? 'production',
        tracesSampleRate: Number((import.meta as any).env?.VITE_SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
        sendDefaultPii: false,
      });
    });
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

initCapacitorBridge().catch(() => { /* ignore */ });

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Backspace') return;
  if (e.isComposing || (e as KeyboardEvent).keyCode === 229) return;

  const t = e.target as HTMLElement | null;
  if (!t) return;
  const tag = t.tagName?.toLowerCase();
  if (tag === 'textarea') return;
  if (tag === 'input') {
    const input = t as HTMLInputElement;
    if (input.disabled || input.readOnly) e.preventDefault();
    return;
  }
  if (t.isContentEditable) return;
  e.preventDefault();
}, { capture: true });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </I18nProvider>
  </React.StrictMode>,
);
