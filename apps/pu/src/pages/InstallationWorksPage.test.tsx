import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import InstallationWorksPage from './InstallationWorksPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

type Work = { id: number; code: string; title: string; defaultPrice: number; sortOrder: number; isBase: boolean };

const baseWork: Work = { id: 1, code: 'install_base', title: 'Монтаж оборудования', defaultPrice: 450, sortOrder: 0, isBase: true };
const extraWork: Work = { id: 2, code: 'drilling', title: 'Штробление стен', defaultPrice: 80, sortOrder: 1, isBase: false };

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <InstallationWorksPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
let works: Work[];

beforeEach(() => {
  works = [baseWork, extraWork];
  fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url.includes('/auth/refresh')) {
      return Promise.resolve(
        jsonResponse({ accessToken: 'token', manager: { id: 2, email: 'admin@example.by', name: null, role: 'ADMIN', venue: null } }),
      );
    }
    if (url.includes('/admin/installation-works/2') && init?.method === 'DELETE') {
      works = works.filter((w) => w.id !== 2);
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (url.includes('/admin/installation-works') && init?.method === 'POST') {
      const created = { ...JSON.parse(init.body as string), id: 3, isBase: false };
      works = [...works, created];
      return Promise.resolve(jsonResponse(created, 201));
    }
    if (url.includes('/installation-works')) {
      return Promise.resolve(jsonResponse(works));
    }
    return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
});

describe('<InstallationWorksPage>', () => {
  it('показывает список работ, включая базовую', async () => {
    renderPage();
    expect(await screen.findByText('Монтаж оборудования (базовая)')).toBeInTheDocument();
    expect(screen.getByText('Штробление стен')).toBeInTheDocument();
  });

  it('у базовой работы нет кнопки «Удалить», у остальных есть', async () => {
    renderPage();
    await screen.findByText('Штробление стен');

    const deleteButtons = screen.getAllByRole('button', { name: 'Удалить' });
    expect(deleteButtons).toHaveLength(1);
  });

  it('удаляет небазовую работу', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('Штробление стен');
    await user.click(screen.getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(screen.queryByText('Штробление стен')).not.toBeInTheDocument());
  });

  it('создаёт новую работу', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('Штробление стен');
    await user.type(screen.getByLabelText('Код'), 'new_code');
    await user.type(screen.getByLabelText('Название'), 'Чистка фильтра');
    await user.type(screen.getByLabelText('Цена по умолчанию'), '100');
    await user.type(screen.getByLabelText('Порядок'), '2');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('Чистка фильтра')).toBeInTheDocument();
  });
});
