import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../../auth/AuthContext';
import UsersPage from './UsersPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const venues = [{ id: 10, name: 'ZenAir', logoUrl: null, bannerUrl: null, phone: '+375 (29) 855-55-96', address: null }];
const users = [
  { id: 2, email: 'admin@example.by', name: null, role: 'ADMIN', venueId: null, active: true, status: 'ACTIVE' },
  { id: 50, email: 'manager@example.by', name: 'Иван', role: 'MANAGER', venueId: 10, active: true, status: 'ACTIVE' },
];

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <UsersPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
let createdBody: unknown;
let lastPatch: { url: string; body: unknown } | null;
let currentUsers: typeof users;

beforeEach(() => {
  createdBody = null;
  lastPatch = null;
  currentUsers = [...users];
  fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url.includes('/auth/refresh')) {
      return Promise.resolve(
        jsonResponse({ accessToken: 'token', manager: { id: 2, email: 'admin@example.by', name: null, role: 'ADMIN', venue: null } }),
      );
    }
    if (url.includes('/admin/users') && init?.method === 'POST') {
      const body = JSON.parse(init.body as string) as { email: string; role: string };
      createdBody = body;
      const created = { id: 60, email: body.email, name: null, role: body.role, venueId: null, active: true, status: 'ACTIVE' };
      currentUsers = [...currentUsers, created];
      return Promise.resolve(jsonResponse(created, 201));
    }
    if (url.includes('/admin/users') && init?.method === 'PATCH') {
      lastPatch = { url, body: JSON.parse(init.body as string) };
      return Promise.resolve(jsonResponse({ ...users[1], ...(lastPatch.body as object) }));
    }
    if (url.includes('/admin/users')) {
      return Promise.resolve(jsonResponse(currentUsers));
    }
    if (url.includes('/admin/venues')) {
      return Promise.resolve(jsonResponse(venues));
    }
    return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
});

describe('<UsersPage>', () => {
  it('показывает список пользователей с названием заведения', async () => {
    renderPage();

    expect(await screen.findByText('manager@example.by · ZenAir')).toBeInTheDocument();
  });

  it('для роли MANAGER показывает выбор заведения, для ADMIN — скрывает', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/manager@example\.by/);

    expect(screen.getByLabelText('Заведение')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Роль'), 'ADMIN');
    expect(screen.queryByLabelText('Заведение')).not.toBeInTheDocument();
  });

  it('без выбранного заведения для роли MANAGER — ошибка валидации, запрос не уходит', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/manager@example\.by/);

    await user.type(screen.getByLabelText('Email'), 'new@example.by');
    await user.type(screen.getByLabelText('Пароль'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Создать пользователя' }));

    expect(await screen.findByText('Выберите заведение', { selector: 'p' })).toBeInTheDocument();
    expect(createdBody).toBeNull();
  });

  it('создаёт пользователя с выбранным заведением', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/manager@example\.by/);

    await user.type(screen.getByLabelText('Email'), 'new@example.by');
    await user.type(screen.getByLabelText('Пароль'), 'password123');
    await user.selectOptions(screen.getByLabelText('Заведение'), '10');
    await user.click(screen.getByRole('button', { name: 'Создать пользователя' }));

    await screen.findByText(/new@example\.by/);
    expect(createdBody).toEqual(expect.objectContaining({ email: 'new@example.by', role: 'MANAGER', venueId: 10 }));
  });

  it('меняет роль пользователя через select в строке', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/manager@example\.by/);

    const row = screen.getByText(/manager@example\.by/).closest('li')!;
    await user.selectOptions(within(row).getByRole('combobox'), 'CLIENT');

    expect(lastPatch).toEqual({ url: expect.stringContaining('/admin/users/50/role'), body: { role: 'CLIENT' } });
  });

  it('своя строка (я сам) — селект роли и кнопка отключения задизейблены', async () => {
    renderPage();
    await screen.findByText(/manager@example\.by/);

    const selfRow = screen.getByText(/admin@example\.by/).closest('li')!;
    expect(within(selfRow).getByRole('combobox')).toBeDisabled();
    expect(within(selfRow).getByRole('button', { name: /Отключить|Включить/ })).toBeDisabled();
  });

  it('отключает пользователя кнопкой в строке', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText(/manager@example\.by/);

    const row = screen.getByText(/manager@example\.by/).closest('li')!;
    await user.click(within(row).getByRole('button', { name: 'Отключить' }));

    expect(lastPatch).toEqual({ url: expect.stringContaining('/admin/users/50/active'), body: { active: false } });
  });
});
