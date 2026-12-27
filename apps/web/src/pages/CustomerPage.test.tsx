import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import CustomerPage from './CustomerPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const customer = {
  id: 42,
  name: 'Иван Иванов',
  phone: '+375 (29) 123-45-67',
  address: 'Минск, Ленина 1',
  notes: 'Просил перезвонить после 18:00',
  quotes: [
    { id: 7, total: 1800, createdAt: '2026-09-01T10:00:00.000Z', status: 'ACCEPTED', managerName: 'Пётр' },
    { id: 3, total: 1200, createdAt: '2026-05-01T10:00:00.000Z', status: 'DECLINED', managerName: 'Пётр' },
  ],
};

function stubFetch(body: unknown, status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
        );
      }
      if (url.includes('/customers/42')) {
        return Promise.resolve(jsonResponse(body, status));
      }
      return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
    }),
  );
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/clients/42']}>
        <AuthProvider>
          <Routes>
            <Route path="/clients/:id" element={<CustomerPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('<CustomerPage>', () => {
  it('показывает клиента и всю его историю обращений', async () => {
    stubFetch(customer);

    renderPage();

    expect(await screen.findByText('Иван Иванов')).toBeInTheDocument();
    expect(screen.getByText('Минск, Ленина 1')).toBeInTheDocument();
    expect(screen.getByText('Просил перезвонить после 18:00')).toBeInTheDocument();
    expect(screen.getByText('КП №7')).toBeInTheDocument();
    expect(screen.getByText('КП №3')).toBeInTheDocument();
  });

  it('считает, сколько обращений принято и на какую сумму', async () => {
    stubFetch(customer);

    renderPage();

    // Принято одно КП из двух, на 1800 BYN — вторая сделка в отказе.
    const accepted = (await screen.findByText('На сумму')).closest('div')!;
    expect(within(accepted).getByText('1800 BYN')).toBeInTheDocument();
  });

  it('даёт позвонить клиенту в один тап', async () => {
    stubFetch(customer);

    renderPage();

    const phone = await screen.findByRole('link', { name: '+375 (29) 123-45-67' });
    expect(phone).toHaveAttribute('href', 'tel:+375291234567');
  });

  it('чужого клиента не показывает', async () => {
    stubFetch({ error: 'Клиент не найден' }, 404);

    renderPage();

    expect(await screen.findByText('Не удалось загрузить клиента')).toBeInTheDocument();
  });
});
