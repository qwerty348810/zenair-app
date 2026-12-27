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

describe('<App> (apps/pu)', () => {
  it('неавторизованного пользователя перенаправляет на /login', async () => {
    renderApp('/');

    expect(await screen.findByRole('heading', { name: /Панель управления/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Войти' })).toBeInTheDocument();
  });

  it('MANAGER попадает на «/» и видит первый раздел — «Моё заведение»', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        // Бэк всегда отдаёт заполненный venue для MANAGER с venueId
        // (include: { venue: true }, см. auth/router.ts) — venue: null
        // бывает только у ADMIN/SUPER_ADMIN, у которых venueId нет вообще.
        const venue = { id: 5, name: 'ZenAir Центр', logoUrl: null, bannerUrl: null, phone: '+375291112233', address: null };
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue } }),
          );
        }
        if (url.includes('/venue')) {
          return Promise.resolve(jsonResponse(venue));
        }
        return Promise.resolve(jsonResponse({ error: 'нет сессии' }, 401));
      }),
    );

    renderApp('/');

    expect(await screen.findByText('Моё заведение')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('ZenAir Центр')).toBeInTheDocument();
  });

  it('ADMIN без Venue не видит «Моё заведение» и попадает на «Заведения», а не на ошибку загрузки', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 2, email: 'a@example.by', name: null, role: 'ADMIN', venue: null } }),
          );
        }
        if (url.includes('/admin/venues')) {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.resolve(jsonResponse({ error: 'нет сессии' }, 401));
      }),
    );

    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'Заведения' })).toBeInTheDocument();
    expect(screen.queryByText('Моё заведение')).not.toBeInTheDocument();
  });

  it('роль CLIENT не пускает ни в один раздел ПУ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 3, email: 'c@example.by', name: null, role: 'CLIENT', venue: null } }),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'нет сессии' }, 401));
      }),
    );

    renderApp('/');

    expect(await screen.findByText('Недостаточно прав, переходим в приложение…')).toBeInTheDocument();
  });
});
