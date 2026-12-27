import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import AnalyticsPage from './AnalyticsPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const analytics = {
  periodDays: 30,
  quotes: { count: 12, total: 14400, averageCheck: 1200, daily: Array.from({ length: 30 }, (_, i) => ({ date: `2026-08-${String(i + 1).padStart(2, '0')}`, quoteCount: 0, quoteTotal: 0 })) },
  jobs: { byStatus: { ASSIGNED: 2, EN_ROUTE: 1, ON_SITE: 0, DONE: 5, CANCELLED: 1 }, overdueCount: 1, cancelledRate: 11.1 },
  conversion: { quoteCount: 12, jobCount: 9, rate: 75 },
  topManagers: [{ label: 'Менеджер Один', count: 8, total: 9600 }],
  topInstallers: [{ label: 'Пётр Монтажников', count: 5 }],
  topProducts: [{ label: 'Кондиционер X', count: 6, total: 6000 }],
  topVenues: [],
};

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <AnalyticsPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({ accessToken: 'token', manager: { id: 2, email: 'manager@example.by', name: null, role: 'MANAGER', venue: null } }),
        );
      }
      if (url.includes('/analytics')) {
        return Promise.resolve(jsonResponse(analytics));
      }
      return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
    }),
  );
});

describe('<AnalyticsPage>', () => {
  it('показывает KPI, разбивку по статусам и топ-списки, без «Топ заведений»', async () => {
    renderPage();

    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByText('14400 BYN')).toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('Менеджер Один')).toBeInTheDocument();
    expect(screen.getByText('Пётр Монтажников')).toBeInTheDocument();
    expect(screen.getByText('Кондиционер X')).toBeInTheDocument();
    expect(screen.queryByText('Топ заведений')).not.toBeInTheDocument();
  });
});
