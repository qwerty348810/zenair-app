import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import SyncPage from './SyncPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <SyncPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn((url: string) => {
    if (url.includes('/auth/refresh')) {
      return Promise.resolve(
        jsonResponse({ accessToken: 'token', manager: { id: 2, email: 'admin@example.by', name: null, role: 'SUPER_ADMIN', venue: null } }),
      );
    }
    return Promise.resolve(jsonResponse({ error: 'нет сессии' }, 401));
  });
  vi.stubGlobal('fetch', fetchMock);
});

describe('<SyncPage>', () => {
  it('запускает синк и показывает результат', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({ accessToken: 'token', manager: { id: 2, email: 'admin@example.by', name: null, role: 'SUPER_ADMIN', venue: null } }),
        );
      }
      if (url.includes('/admin/sync-products') && init?.method === 'POST') {
        return Promise.resolve(jsonResponse({ total: 5, upserted: 4, deactivated: 1, skipped: [] }));
      }
      return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
    });

    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Синхронизировать' }));

    expect(await screen.findByText('Всего в WooCommerce: 5')).toBeInTheDocument();
    expect(screen.getByText('Обновлено/создано: 4')).toBeInTheDocument();
    expect(screen.getByText('Снято с публикации: 1')).toBeInTheDocument();
  });

  it('при ошибке показывает сообщение', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({ accessToken: 'token', manager: { id: 2, email: 'admin@example.by', name: null, role: 'SUPER_ADMIN', venue: null } }),
        );
      }
      if (url.includes('/admin/sync-products') && init?.method === 'POST') {
        return Promise.resolve(jsonResponse({ error: 'WooCommerce недоступен' }, 502));
      }
      return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
    });

    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Синхронизировать' }));

    expect(await screen.findByText('WooCommerce недоступен')).toBeInTheDocument();
  });
});
