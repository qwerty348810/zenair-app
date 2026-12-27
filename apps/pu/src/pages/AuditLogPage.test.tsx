import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import AuditLogPage from './AuditLogPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const logs = [
  {
    id: 1,
    actorName: 'Менеджер',
    actorEmail: 'manager@example.by',
    action: 'venue.update',
    targetType: 'Venue',
    targetId: 10,
    venueId: 10,
    changes: { phone: { from: '+375291111111', to: '+375292222222' } },
    createdAt: '2026-08-07T10:00:00.000Z',
  },
];

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <AuditLogPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('<AuditLogPage>', () => {
  it('показывает записи журнала своего заведения', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'manager@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/audit-logs')) {
          return Promise.resolve(jsonResponse(logs));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    expect(await screen.findByText('Изменение заведения')).toBeInTheDocument();
    expect(screen.getByText('Менеджер')).toBeInTheDocument();
    expect(screen.getByText(/phone/)).toBeInTheDocument();
    expect(screen.getByText(/\+375291111111 → \+375292222222/)).toBeInTheDocument();
  });

  it('«Скачать CSV» строит Blob и запускает скачивание (содержимое CSV — см. lib/auditLogCsv.test.ts)', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'manager@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/audit-logs')) {
          return Promise.resolve(jsonResponse(logs));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );
    // jsdom не реализует URL.createObjectURL — навешиваем/убираем вручную
    // (тот же приём, что в apps/web/src/lib/quoteExport.test.ts).
    const createObjectURL = vi.fn(() => 'blob:mock');
    (URL as unknown as { createObjectURL: typeof createObjectURL }).createObjectURL = createObjectURL;
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = vi.fn();
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      renderPage();

      await screen.findByText('Изменение заведения');
      await user.click(screen.getByRole('button', { name: 'Скачать CSV' }));

      expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
      expect(anchorClick).toHaveBeenCalled();
    } finally {
      delete (URL as { createObjectURL?: unknown }).createObjectURL;
      delete (URL as { revokeObjectURL?: unknown }).revokeObjectURL;
    }
  });

  it('без записей — «Записей пока нет», без кнопки «Скачать CSV»', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'manager@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/audit-logs')) {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    expect(await screen.findByText('Записей пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Скачать CSV' })).not.toBeInTheDocument();
  });
});
