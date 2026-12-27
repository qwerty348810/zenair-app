import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import AccountPage from './AccountPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/account']}>
        <AuthProvider>
          <Routes>
            <Route path="/account" element={<AccountPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('<AccountPage>', () => {
  it('сохраняет PIN', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: 'Иван', role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/auth/pin') && init?.method === 'PATCH') {
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    const input = await screen.findByLabelText('Новый PIN');
    await user.type(input, '1234');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('PIN сохранён')).toBeInTheDocument();
  });

  it('невалидный PIN — ошибка валидации, запрос не уходит', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: 'Иван', role: 'MANAGER', venue: null } }),
        );
      }
      return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    const input = await screen.findByLabelText('Новый PIN');
    await user.type(input, '12');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('PIN — 4 цифры')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/auth/pin'), expect.anything());
  });
});
