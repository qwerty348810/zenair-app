import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { setTerminalBinding } from './lib/terminalBinding';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderApp() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  // AuthProvider при монтировании пытается тихо восстановить сессию через
  // POST /api/auth/refresh — в тесте cookie нет, поэтому по умолчанию 401.
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'нет сессии' }, 401)));
});

describe('<App> (apps/terminal)', () => {
  it('непривязанное устройство показывает форму привязки', async () => {
    renderApp();

    expect(await screen.findByRole('heading', { name: /Терминал/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Привязать терминал' })).toBeInTheDocument();
  });

  it('привязывает устройство и переходит к выбору сотрудника', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(jsonResponse({ error: 'нет сессии' }, 401));
        }
        if (url.includes('/auth/terminal-bind')) {
          return Promise.resolve(jsonResponse({ venueId: 10, venueName: 'ZenAir Центр' }));
        }
        if (url.includes('/auth/pin-candidates')) {
          return Promise.resolve(jsonResponse([{ id: 3, name: 'Пётр Монтажников', email: 'p@example.by' }]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderApp();

    await user.type(await screen.findByLabelText('Email'), 'manager@example.by');
    await user.type(screen.getByLabelText('Пароль'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Привязать терминал' }));

    expect(await screen.findByText('ZenAir Центр')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Пётр Монтажников' })).toBeInTheDocument();
  });

  it('привязанное устройство сразу показывает список сотрудников, вход по PIN ведёт на доску', async () => {
    setTerminalBinding({ venueId: 10, venueName: 'ZenAir Центр' });
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(jsonResponse({ error: 'нет сессии' }, 401));
        }
        if (url.includes('/auth/pin-candidates')) {
          return Promise.resolve(jsonResponse([{ id: 3, name: 'Пётр Монтажников', email: 'p@example.by' }]));
        }
        if (url.includes('/auth/pin-login') && init?.method === 'POST') {
          return Promise.resolve(
            jsonResponse({
              accessToken: 'token',
              manager: { id: 3, email: 'p@example.by', name: 'Пётр Монтажников', role: 'INSTALLER', venue: null },
            }),
          );
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderApp();

    await user.click(await screen.findByRole('button', { name: 'Пётр Монтажников' }));
    for (const digit of ['1', '2', '3', '4']) {
      await user.click(screen.getByRole('button', { name: `Цифра ${digit}` }));
    }

    expect(await screen.findByText('Нет заявок на монтаж')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Новый заказ' })).toBeInTheDocument();
  });
});
