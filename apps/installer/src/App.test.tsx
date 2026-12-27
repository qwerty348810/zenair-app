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
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'нет сессии' }, 401)));
});

describe('<App> (apps/installer)', () => {
  it('неавторизованного пользователя перенаправляет на /login', async () => {
    renderApp('/');

    expect(await screen.findByRole('heading', { name: /Монтажник/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Войти' })).toBeInTheDocument();
  });

  it('INSTALLER попадает на «/» и видит список заявок', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({
              accessToken: 'token',
              manager: { id: 3, email: 'i@example.by', name: 'Пётр Монтажников', role: 'INSTALLER', venue: null },
            }),
          );
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.resolve(jsonResponse({ error: 'нет сессии' }, 401));
      }),
    );

    renderApp('/');

    expect(await screen.findByText('Мои заявки')).toBeInTheDocument();
    expect(await screen.findByText('Пока нет назначенных заявок')).toBeInTheDocument();
  });

  it('роль MANAGER не пускает в apps/installer', async () => {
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

    renderApp('/');

    expect(await screen.findByText('Недостаточно прав, переходим в приложение…')).toBeInTheDocument();
  });
});
