import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './app';
import { ErrorBoundary } from './components/error-boundary';
import { Toasts } from './components/toasts';
import { SessionProvider } from './lib/session';
import { ApiError } from './lib/api';
import './style.css';
const client = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) =>
        !(
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500
        ) && count < 1,
      staleTime: 15000,
      refetchOnWindowFocus: true,
    },
  },
});
// Keep components out of this file: the development server would then run it
// again after an edit and start a second app in the same page.
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <SessionProvider>
            <App />
          </SessionProvider>
        </BrowserRouter>
        <Toasts />
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
