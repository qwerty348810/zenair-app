import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PublicQuotePage from './PublicQuotePage';

const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

const publicQuote = {
  id: 2,
  createdAt: '2026-08-02T00:00:00.000Z',
  client: { name: 'Иван Иванов', phone: '+375291234567', address: 'Минск' },
  items: [{ productId: 1, name: 'Gree Amber Prestige GWH09YE', price: 1350, qty: 1, imageUrl: null, attributes: {} }],
  works: [{ code: 'install_base', title: 'Монтаж оборудования', price: 450, qty: 1, isBase: true }],
  discount: 0,
  prepayment: 0,
  guarantee: 36,
  delivery: 3,
  dayWorks: 7,
  total: 1800,
  venueName: 'ZenAir Минск',
  venueLogoUrl: null,
  venuePhone: '+375 (29) 855-55-96',
  venueAddress: null,
  managerName: 'Пётр',
  status: 'VIEWED',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/q/${TOKEN}`]}>
        <Routes>
          <Route path="/q/:token" element={<PublicQuotePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('<PublicQuotePage>', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('показывает КП заказчику по ссылке, без авторизации', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(publicQuote));
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    expect(await screen.findByText(/Коммерческое предложение для: Иван Иванов/)).toBeInTheDocument();
    expect(screen.getByText('Gree Amber Prestige GWH09YE')).toBeInTheDocument();
    // Документ запрошен по публичной ручке, а не по внутренней /quotes/:id.
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(`/api/public/quotes/${TOKEN}`),
      expect.anything(),
    );
  });

  it('даёт позвонить в заведение', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(publicQuote)));

    renderPage();

    const call = await screen.findByRole('link', { name: /Позвонить ZenAir Минск/ });
    expect(call).toHaveAttribute('href', 'tel:+375298555596');
  });

  it('по неизвестной ссылке показывает понятное сообщение, а не пустой экран', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'КП не найдено' }, 404)));

    renderPage();

    expect(await screen.findByText('Предложение не найдено')).toBeInTheDocument();
  });
});

describe('<PublicQuotePage> — согласие клиента', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('клиент принимает предложение прямо со страницы', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return Promise.resolve(jsonResponse({ status: 'ACCEPTED' }));
      return Promise.resolve(jsonResponse(publicQuote));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Принимаю предложение' }));

    expect(await screen.findByText('Спасибо, предложение принято')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(`/api/public/quotes/${TOKEN}/accept`),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('уже принятое КП показывает подтверждение вместо кнопки', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ...publicQuote, status: 'ACCEPTED' })));

    renderPage();

    expect(await screen.findByText('Спасибо, предложение принято')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Принимаю предложение' })).not.toBeInTheDocument();
  });

  it('по КП с отметкой отказа согласиться уже нельзя', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ...publicQuote, status: 'DECLINED' })));

    renderPage();

    expect(await screen.findByText(/больше не актуально/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Принимаю предложение' })).not.toBeInTheDocument();
  });
});
