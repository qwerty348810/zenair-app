import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import UsersPage from './UsersPage';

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

const admin: User = { id: 2, email: 'admin@example.by', name: null, role: 'ADMIN', venueId: null, active: true, status: 'ACTIVE' };
const manager: User = {
  id: 3,
  email: 'manager@example.by',
  name: 'Менеджер',
  role: 'MANAGER',
  venueId: 1,
  active: true,
  status: 'ACTIVE',
};
const venues = [{ id: 1, name: 'ZenAir Центр', logoUrl: null, bannerUrl: null, phone: '+375291112233', address: null }];
// authResponseSchema/managerSchema (см. packages/shared) хотят поле `venue`
// (объект заведения или null), а не `venueId` из AdminUser — отдельный
// литерал для /auth/refresh, не путать с элементами списка `users`.
const authManager = { id: admin.id, email: admin.email, name: admin.name, role: admin.role, venue: null };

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
let users: User[];

beforeEach(() => {
  users = [admin, manager];
  fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url.includes('/auth/refresh')) {
      return Promise.resolve(jsonResponse({ accessToken: 'token', manager: authManager }));
    }
    if (url.includes('/admin/users/3/status') && init?.method === 'PATCH') {
      const body = JSON.parse(init.body as string);
      users = users.map((u) => (u.id === 3 ? { ...u, status: body.status, active: body.status === 'ACTIVE' } : u));
      return Promise.resolve(jsonResponse(users[1]));
    }
    if (url.includes('/admin/users') && init?.method === 'POST') {
      const created = { ...JSON.parse(init.body as string), id: 4, active: true, status: 'ACTIVE' };
      users = [...users, created];
      return Promise.resolve(jsonResponse(created, 201));
    }
    if (url.includes('/admin/users')) {
      return Promise.resolve(jsonResponse(users));
    }
    if (url.includes('/admin/venues')) {
      return Promise.resolve(jsonResponse(venues));
    }
    return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
});

describe('<UsersPage>', () => {
  it('показывает список пользователей с их заведением', async () => {
    renderPage();
    // Ждём именно email из строки таблицы, а не «Менеджер»/«ZenAir Центр» —
    // те же подписи есть и в статичных select «Роль»/«Заведение» формы
    // создания, готовы сразу, до загрузки списка, и раньше маскировали так
    // и не подгрузившийся список. Проверяем содержимое именно строки.
    await screen.findByText('manager@example.by');
    const rows = screen.getAllByRole('row');
    const managerRow = rows.find((r) => r.textContent?.includes('manager@example.by'));
    expect(managerRow).toBeDefined();
    // Не within(...).getByText('Менеджер') — та же подпись есть и в
    // role-select этой же строки (rowActions), напрямую через ячейку.
    expect((managerRow as HTMLTableRowElement).cells[0].textContent).toBe('Менеджер');
    expect(within(managerRow!).getByText('ZenAir Центр')).toBeInTheDocument();
  });

  it('поле «Заведение» появляется только для MANAGER/CLIENT', async () => {
    renderPage();
    // Ждём именно email из строки таблицы, а не «Менеджер» — та же подпись
    // есть и в статичном select «Роль» формы создания, готова сразу, до
    // загрузки списка, и раньше маскировала так и не подгрузившийся список.
    await screen.findByText('manager@example.by');

    expect(screen.getByLabelText('Заведение')).toBeInTheDocument();
    await userEvent.setup().selectOptions(screen.getByLabelText('Роль'), 'ADMIN');
    expect(screen.queryByLabelText('Заведение')).not.toBeInTheDocument();
  });

  it('себе нельзя сменить роль или статус', async () => {
    renderPage();
    // Ждём именно email из строки таблицы, а не «Менеджер» — та же подпись
    // есть и в статичном select «Роль» формы создания, готова сразу, до
    // загрузки списка, и раньше маскировала так и не подгрузившийся список.
    await screen.findByText('manager@example.by');

    const rows = screen.getAllByRole('row');
    const adminRow = rows.find((r) => r.textContent?.includes('admin@example.by'));
    expect(adminRow).toBeDefined();
    const comboboxes = within(adminRow!).getAllByRole('combobox');
    expect(comboboxes).toHaveLength(2);
    comboboxes.forEach((box) => expect(box).toBeDisabled());
  });

  it('меняет статус не-себя после подтверждения', async () => {
    const user = userEvent.setup();
    renderPage();

    // Ждём именно email из строки таблицы, а не «Менеджер» — та же подпись
    // есть и в статичном select «Роль» формы создания, готова сразу, до
    // загрузки списка, и раньше маскировала так и не подгрузившийся список.
    await screen.findByText('manager@example.by');
    const rows = screen.getAllByRole('row');
    const managerRow = rows.find((r) => r.textContent?.includes('manager@example.by'));
    const [, statusSelect] = within(managerRow!).getAllByRole('combobox');
    await user.selectOptions(statusSelect, 'DISABLED');

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Действительно ли вы хотите изменить статус пользователя?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Да' }));

    // «Отключён» встречается и в опции select — сверяем именно ячейку
    // «Статус» строки (индекс 3: Имя/Email/Заведение/Статус), а не текст на
    // странице целиком.
    await waitFor(() => expect((managerRow as HTMLTableRowElement).cells[3].textContent).toBe('Отключён'));
  });

  it('отмена в диалоге не меняет статус', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('manager@example.by');
    const rows = screen.getAllByRole('row');
    const managerRow = rows.find((r) => r.textContent?.includes('manager@example.by'));
    const [, statusSelect] = within(managerRow!).getAllByRole('combobox');
    await user.selectOptions(statusSelect, 'DELETED');

    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/status'), expect.anything());
  });
});
