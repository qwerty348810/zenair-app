import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import './index.css';

const queryClient = new QueryClient();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* basename — приложение живёт под /installer (см. apps/api/src/app.ts),
        внутри App роуты пишем относительными путями, как в обычном
        самостоятельном SPA (тот же приём, что apps/pu/src/main.tsx). */}
    <BrowserRouter basename="/installer">
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
