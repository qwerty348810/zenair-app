import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import AdminAuditLogPage from './AdminAuditLogPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const logs = [
  {
    id: 1,
    actorName: null,
    actorEmail: 'admin@example.by',
    action: 'installation_work.update',
    targetType: 'InstallationWork',
    targetId: 5,
    venueId: null,
    changes: { defaultPrice: { from: 80, to: 95 } },
    createdAt: '2026-08-07T11:00:00.000Z',
  },
];

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <AdminAuditLogPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function stubFetch(role: string, deleteHandler?: () => void) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(jsonResponse({ accessToken: 'token', manager: { id: 6, email: 'admin@example.by', name: null, role, venue: null } }));
      }
      if (url.includes('/admin/venues')) {
        return Promise.resolve(jsonResponse([{ id: 10, name: 'ZenAir Центр', logoUrl: null, bannerUrl: null, phone: '+375291112233', address: null }]));
      }
      if (url.includes('/audit-logs') && init?.method === 'DELETE') {
        deleteHandler?.();
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.includes('/audit-logs')) {
        return Promise.resolve(jsonResponse(logs));
      }
      return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
    }),
  );
}

describe('<AdminAuditLogPage>', () => {
  it('ADMIN видит журнал, но без кнопки «Очистить логи»', async () => {
    stubFetch('ADMIN');
    renderPage();

    expect(await screen.findByText('Изменение монтажной работы')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Очистить логи' })).not.toBeInTheDocument();
  });

  it('«Скачать CSV» доступна и ADMIN (не только SUPER_ADMIN)', async () => {
    stubFetch('ADMIN');
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:mock');
    (URL as unknown as { createObjectURL: typeof createObjectURL }).createObjectURL = createObjectURL;
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = vi.fn();
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      renderPage();

      await screen.findByText('Изменение монтажной работы');
      await user.click(screen.getByRole('button', { name: 'Скачать CSV' }));

      expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
      expect(anchorClick).toHaveBeenCalled();
    } finally {
      delete (URL as { createObjectURL?: unknown }).createObjectURL;
      delete (URL as { revokeObjectURL?: unknown }).revokeObjectURL;
    }
  });

  it('SUPER_ADMIN может очистить логи через подтверждение', async () => {
    let deleteCalled = false;
    stubFetch('SUPER_ADMIN', () => {
      deleteCalled = true;
    });
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('Изменение монтажной работы');
    await user.click(screen.getByRole('button', { name: 'Очистить логи' }));
    expect(screen.getByText('Точно очистить все логи?')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Да, очистить' }));

    expect(await screen.findByRole('button', { name: 'Очистить логи' })).toBeInTheDocument();
    expect(deleteCalled).toBe(true);
  });
});
