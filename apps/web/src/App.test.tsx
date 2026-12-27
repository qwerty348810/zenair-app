import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderApp(initialEntry: string) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  // AuthProvider при монтировании пытается тихо восстановить сессию через
  // POST /api/auth/refresh — в тесте cookie нет, поэтому всегда отвечаем 401.
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(jsonResponse({ error: 'нет сессии' }, 401)),
  );
});

describe('<App>', () => {
  it('неавторизованного пользователя перенаправляет на /login', async () => {
    renderApp('/');

    expect(await screen.findByRole('heading', { name: /ZenAir КП/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Войти' })).toBeInTheDocument();
  });

  it('обычного менеджера уводит с /admin на главный экран', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'нет сессии' }, 401));
      }),
    );

    renderApp('/admin');

    // Редиректнуло на «/» — это HomePage, там есть кнопка «Печать» из нижнего меню.
    expect(await screen.findByRole('button', { name: 'Печать' })).toBeInTheDocument();
    expect(screen.queryByText('ZenAir КП — панель управления')).not.toBeInTheDocument();
  });

  it('ADMIN уводит со старой /admin на главный экран (старая ПУ сужена до SUPER_ADMIN)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 2, email: 'admin@example.by', name: null, role: 'ADMIN', venue: null } }),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'нет сессии' }, 401));
      }),
    );

    renderApp('/admin');

    expect(await screen.findByRole('button', { name: 'Печать' })).toBeInTheDocument();
    expect(screen.queryByText('ZenAir КП — панель управления')).not.toBeInTheDocument();
  });

  it('SUPER_ADMIN попадает в старую ПУ по /admin', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 3, email: 'super@example.by', name: null, role: 'SUPER_ADMIN', venue: null } }),
          );
        }
        if (url.includes('/admin/venues')) {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.resolve(jsonResponse({ error: 'нет сессии' }, 401));
      }),
    );

    renderApp('/admin');

    expect(await screen.findByText('ZenAir КП — панель управления')).toBeInTheDocument();
  });
});
