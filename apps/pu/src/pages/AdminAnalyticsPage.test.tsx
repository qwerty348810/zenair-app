import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import AdminAnalyticsPage from './AdminAnalyticsPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const overallAnalytics = {
  periodDays: 30,
  quotes: { count: 20, total: 24000, averageCheck: 1200, daily: [] },
  jobs: { byStatus: { ASSIGNED: 0, EN_ROUTE: 0, ON_SITE: 0, DONE: 0, CANCELLED: 0 }, overdueCount: 0, cancelledRate: 0 },
  conversion: { quoteCount: 20, jobCount: 15, rate: 75 },
  topManagers: [],
  topInstallers: [],
  topProducts: [],
  topVenues: [
    { label: 'ZenAir Центр', count: 12, total: 14400 },
    { label: 'ZenAir Юг', count: 8, total: 9600 },
  ],
};

const venueAnalytics = {
  ...overallAnalytics,
  quotes: { count: 12, total: 14400, averageCheck: 1200, daily: [] },
  topVenues: [],
};

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <AdminAnalyticsPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn((url: string) => {
    if (url.includes('/auth/refresh')) {
      return Promise.resolve(
        jsonResponse({ accessToken: 'token', manager: { id: 6, email: 'admin@example.by', name: null, role: 'ADMIN', venue: null } }),
      );
    }
    if (url.includes('/admin/venues')) {
      return Promise.resolve(
        jsonResponse([
          { id: 10, name: 'ZenAir Центр', logoUrl: null, bannerUrl: null, phone: '+375291112233', address: null },
          { id: 20, name: 'ZenAir Юг', logoUrl: null, bannerUrl: null, phone: '+375291112244', address: null },
        ]),
      );
    }
    if (url.includes('/analytics?venueId=10')) {
      return Promise.resolve(jsonResponse(venueAnalytics));
    }
    if (url.includes('/analytics')) {
      return Promise.resolve(jsonResponse(overallAnalytics));
    }
    return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
});

describe('<AdminAnalyticsPage>', () => {
  it('по умолчанию — все заведения, показывает «Топ заведений»', async () => {
    renderPage();

    expect(await screen.findByText('20')).toBeInTheDocument();
    expect(screen.getByText('Топ заведений')).toBeInTheDocument();
    // Название встречается дважды — в <option> пикера и в списке «Топ заведений».
    expect(screen.getAllByText('ZenAir Центр').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ZenAir Юг').length).toBeGreaterThan(0);
  });

  it('выбор заведения в списке дёргает /analytics?venueId= и прячет «Топ заведений»', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('20');
    await user.selectOptions(screen.getByLabelText('Заведение'), '10');

    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/analytics?venueId=10'), expect.anything());
    expect(screen.queryByText('Топ заведений')).not.toBeInTheDocument();
  });
});
