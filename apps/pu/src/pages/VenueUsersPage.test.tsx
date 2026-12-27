import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import VenueUsersPage from './VenueUsersPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

type User = {
  id: number;
  email: string;
  name: string | null;
  role: string;
  venueId: number | null;
  active: boolean;
  status: string;
};

const employee: User = {
  id: 5,
  email: 'staff@example.by',
  name: 'Иван',
  role: 'CLIENT',
  venueId: 1,
  active: true,
  status: 'ACTIVE',
};

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <VenueUsersPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
let users: User[];

beforeEach(() => {
  users = [employee];
  fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url.includes('/auth/refresh')) {
      return Promise.resolve(
        jsonResponse({ accessToken: 'token', manager: { id: 9, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
      );
    }
    if (url.includes('/venue/users/5/status') && init?.method === 'PATCH') {
      const body = JSON.parse(init.body as string);
      users = users.map((u) => (u.id === 5 ? { ...u, status: body.status, active: body.status === 'ACTIVE' } : u));
      return Promise.resolve(jsonResponse(users[0]));
    }
    if (url.includes('/venue/users') && init?.method === 'POST') {
      // Пустое «Имя» после zod-трансформа (optionalTrimmed) становится
      // undefined и пропадает при JSON.stringify — adminUserSchema требует
      // name: string|null (не undefined), поэтому явно подставляем null,
      // как это делал бы реальный бэк для колонки без значения.
      const body = JSON.parse(init.body as string) as { email: string; password: string; name?: string };
      const created = { id: 6, email: body.email, name: body.name ?? null, role: 'CLIENT', venueId: 1, active: true, status: 'ACTIVE' };
      users = [...users, created];
      return Promise.resolve(jsonResponse(created, 201));
    }
    if (url.includes('/venue/users')) {
      return Promise.resolve(jsonResponse(users));
    }
    return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
});

describe('<VenueUsersPage>', () => {
  it('показывает список сотрудников заведения', async () => {
    renderPage();
    const row = (await screen.findByText('Иван')).closest('tr')!;
    // «Активен» есть и в опции select статуса — сверяем именно ячейку
    // «Статус» строки (индекс 2: Имя/Email/Статус), а не текст на странице.
    expect(row.cells[2].textContent).toBe('Активен');
  });

  it('отключает активного сотрудника после подтверждения', async () => {
    const user = userEvent.setup();
    renderPage();

    const row = (await screen.findByText('Иван')).closest('tr')!;
    await user.selectOptions(within(row).getByRole('combobox'), 'DISABLED');

    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Да' }));

    await waitFor(() => expect(row.cells[2].textContent).toBe('Отключён'));
  });

  it('создаёт нового сотрудника', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('Иван');
    await user.type(screen.getByLabelText('Email'), 'new@example.by');
    await user.type(screen.getByLabelText('Пароль'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('new@example.by')).toBeInTheDocument();
  });
});
