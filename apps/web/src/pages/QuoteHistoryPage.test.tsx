import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import QuoteHistoryPage from './QuoteHistoryPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <QuoteHistoryPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('<QuoteHistoryPage>', () => {
  it('показывает список КП заведения', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 2,
                clientName: 'Иван Иванов',
                clientPhone: '+375291234567',
                total: 1800,
                createdAt: '2026-08-02T10:30:00.000Z',
                managerName: 'Пётр',
                managerEmail: 'p@example.by',
                status: 'SENT',
              },
            ]),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    expect(await screen.findByText('Иван Иванов')).toBeInTheDocument();
    expect(screen.getByText('+375291234567')).toBeInTheDocument();
    expect(screen.getByText('1800 BYN')).toBeInTheDocument();
    expect(screen.getByText('Пётр')).toBeInTheDocument();
  });

  it('пустая история показывает заглушку', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes')) {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    expect(await screen.findByText('КП пока не выдавались')).toBeInTheDocument();
  });

  it('поиск по имени/телефону и сброс фильтра', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 2,
                clientName: 'Иван Иванов',
                clientPhone: '+375291234567',
                total: 1800,
                createdAt: '2026-08-02T10:30:00.000Z',
                managerName: 'Пётр',
                managerEmail: 'p@example.by',
                status: 'SENT',
              },
              {
                id: 3,
                clientName: 'Мария Петрова',
                clientPhone: '+375297654321',
                total: 900,
                createdAt: '2026-08-03T09:00:00.000Z',
                managerName: 'Пётр',
                managerEmail: 'p@example.by',
                status: 'SENT',
              },
            ]),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await screen.findByText('Иван Иванов');
    expect(screen.getByText('Мария Петрова')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Имя или телефон'), 'мария');
    expect(screen.queryByText('Иван Иванов')).not.toBeInTheDocument();
    expect(screen.getByText('Мария Петрова')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Имя или телефон'), 'зет');
    expect(await screen.findByText('Ничего не найдено по этим условиям')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Сбросить' }));
    expect(await screen.findByText('Иван Иванов')).toBeInTheDocument();
    expect(screen.getByText('Мария Петрова')).toBeInTheDocument();
  });

  it('фильтр по дате отсекает КП вне диапазона', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 2,
                clientName: 'Иван Иванов',
                clientPhone: '+375291234567',
                total: 1800,
                createdAt: '2026-08-01T10:30:00.000Z',
                managerName: 'Пётр',
                managerEmail: 'p@example.by',
                status: 'SENT',
              },
              {
                id: 3,
                clientName: 'Мария Петрова',
                clientPhone: '+375297654321',
                total: 900,
                createdAt: '2026-08-05T09:00:00.000Z',
                managerName: 'Пётр',
                managerEmail: 'p@example.by',
                status: 'SENT',
              },
            ]),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await screen.findByText('Иван Иванов');

    const dateFromInput = screen.getByLabelText('С');
    await user.type(dateFromInput, '2026-08-03');

    expect(screen.queryByText('Иван Иванов')).not.toBeInTheDocument();
    expect(screen.getByText('Мария Петрова')).toBeInTheDocument();
  });

  it('фильтр по менеджеру появляется только при нескольких менеджерах и сужает список', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 2,
                clientName: 'Иван Иванов',
                clientPhone: '+375291234567',
                total: 1800,
                createdAt: '2026-08-02T10:30:00.000Z',
                managerName: 'Пётр',
                managerEmail: 'p@example.by',
                status: 'SENT',
              },
              {
                id: 3,
                clientName: 'Мария Петрова',
                clientPhone: '+375297654321',
                total: 900,
                createdAt: '2026-08-03T09:00:00.000Z',
                managerName: 'Анна',
                managerEmail: 'a@example.by',
                status: 'ACCEPTED',
              },
            ]),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await screen.findByText('Иван Иванов');
    expect(screen.getByText('Мария Петрова')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Менеджер'), 'p@example.by');

    expect(screen.getByText('Иван Иванов')).toBeInTheDocument();
    expect(screen.queryByText('Мария Петрова')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Сбросить' }));
    expect(await screen.findByText('Мария Петрова')).toBeInTheDocument();
  });

  it('с единственным менеджером фильтр по менеджеру не показывается', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 2,
                clientName: 'Иван Иванов',
                clientPhone: '+375291234567',
                total: 1800,
                createdAt: '2026-08-02T10:30:00.000Z',
                managerName: 'Пётр',
                managerEmail: 'p@example.by',
                status: 'SENT',
              },
            ]),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await screen.findByText('Иван Иванов');
    expect(screen.queryByLabelText('Менеджер')).not.toBeInTheDocument();
  });

  it('«Скачать CSV» строит Blob и запускает скачивание (содержимое CSV — см. lib/quoteHistoryCsv.test.ts)', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 2,
                clientName: 'Иван Иванов',
                clientPhone: '+375291234567',
                total: 1800,
                createdAt: '2026-08-02T10:30:00.000Z',
                managerName: 'Пётр',
                managerEmail: 'p@example.by',
                status: 'SENT',
              },
            ]),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    // jsdom не реализует URL.createObjectURL — прямое присвоение/delete,
    // тот же приём, что в quoteExport.test.ts/AuditLogPage.test.tsx.
    const createObjectURL = vi.fn(() => 'blob:fake');
    (URL as unknown as { createObjectURL: typeof createObjectURL }).createObjectURL = createObjectURL;
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = vi.fn();
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      renderPage();

      await screen.findByText('Иван Иванов');
      await user.click(screen.getByRole('button', { name: 'Скачать CSV' }));

      expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
      expect(anchorClick).toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      delete (URL as { createObjectURL?: unknown }).createObjectURL;
      delete (URL as { revokeObjectURL?: unknown }).revokeObjectURL;
    }
  });
});

describe('<QuoteHistoryPage> — фильтр по статусу', () => {
  it('сужает список до выбранного статуса', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 2,
                clientName: 'Иван Иванов',
                clientPhone: '+375291234567',
                total: 1800,
                createdAt: '2026-08-02T10:30:00.000Z',
                managerName: 'Пётр',
                managerEmail: 'p@example.by',
                status: 'ACCEPTED',
              },
              {
                id: 3,
                clientName: 'Мария Петрова',
                clientPhone: '+375297654321',
                total: 900,
                createdAt: '2026-08-03T09:00:00.000Z',
                managerName: 'Пётр',
                managerEmail: 'p@example.by',
                status: 'SENT',
              },
            ]),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    // «Принято» есть и в бейдже строки, и в списке фильтра — проверяем
    // именно бейдж внутри карточки КП.
    const row = (await screen.findByText('Иван Иванов')).closest('a')!;
    expect(within(row).getByText('Принято')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Статус'), 'ACCEPTED');

    expect(screen.getByText('Иван Иванов')).toBeInTheDocument();
    expect(screen.queryByText('Мария Петрова')).not.toBeInTheDocument();
  });
});
