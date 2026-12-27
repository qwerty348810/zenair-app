import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import QuoteDetailPage from './QuoteDetailPage';

vi.mock('../lib/quoteExport', () => ({
  exportQuotePng: vi.fn().mockResolvedValue(undefined),
  exportQuotePdf: vi.fn().mockResolvedValue(undefined),
  buildQuoteFilename: (name: string, ext: string) => `КП_${name}_2026-08-01.${ext}`,
}));

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderPage(quoteId = 5) {
  // retry: false — иначе дефолтные 3 повтора react-query на 404 не успевают
  // отработать за таймаут findByText, и тест «не найдено» зависает на «Загрузка…».
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/history/${quoteId}`]}>
        <AuthProvider>
          <Routes>
            <Route path="/history/:id" element={<QuoteDetailPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const quoteDetail = {
  id: 5,
  createdAt: '2026-08-02T10:30:00.000Z',
  client: { name: 'Иван Иванов', phone: '+375291234567', address: null, notes: null },
  items: [
    { productId: 1, name: 'Gree Amber Prestige GWH09YE', price: 1350, qty: 1, imageUrl: null, attributes: { area: '25 м²' } },
  ],
  works: [{ code: 'install_base', title: 'Монтаж оборудования', price: 450, qty: 1, isBase: true }],
  discount: 10,
  prepayment: 50,
  guarantee: 36,
  delivery: 3,
  dayWorks: 7,
  total: 1665,
  venueName: 'ZenAir',
  venueLogoUrl: null,
  venuePhone: '+375 (29) 855-55-96',
  venueAddress: null,
  managerName: 'Пётр',
  managerEmail: 'p@example.by',
  publicToken: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
  clientId: 42,
  status: 'VIEWED',
  viewedAt: '2026-08-02T10:15:00.000Z',
  decidedAt: null,
  declineReason: null,
};

describe('<QuoteDetailPage>', () => {
  it('показывает документ КП из сохранённого снепшота', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes/5')) {
          return Promise.resolve(jsonResponse(quoteDetail));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    expect(await screen.findByText('Gree Amber Prestige GWH09YE')).toBeInTheDocument();
    expect(screen.getByText('Иван Иванов')).toBeInTheDocument();
    // Итог — сохранённый quote.total (источник правды), а не пересчитанный
    // с нуля; равенство здесь совпадение верных входных данных фикстуры.
    expect(screen.getByText('1665 BYN')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Скачать PNG' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Скачать PDF' })).toBeInTheDocument();
  });

  it('даёт ссылку на КП для заказчика', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes/5')) {
          return Promise.resolve(jsonResponse(quoteDetail));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    expect(await screen.findByRole('button', { name: 'Отправить ссылку' })).toBeInTheDocument();
    expect(screen.getByText(`${window.location.origin}/q/${quoteDetail.publicToken}`)).toBeInTheDocument();
  });

  it('показывает заметку о клиенте, если она есть в снепшоте', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes/5')) {
          return Promise.resolve(
            jsonResponse({ ...quoteDetail, client: { ...quoteDetail.client, notes: 'Просил перезвонить после 18:00' } }),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    expect(await screen.findByText('Просил перезвонить после 18:00')).toBeInTheDocument();
  });

  it('не найдено — показывает ошибку', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes/5')) {
          return Promise.resolve(jsonResponse({ error: 'КП не найдено' }, 404));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    expect(await screen.findByText('Не удалось загрузить КП')).toBeInTheDocument();
  });

  it('MANAGER создаёт заявку на монтаж выбранному монтажнику', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/quotes/5')) {
          return Promise.resolve(jsonResponse(quoteDetail));
        }
        if (url.includes('/jobs/installers')) {
          return Promise.resolve(jsonResponse([{ id: 3, name: 'Пётр Монтажников', email: 'installer@example.by' }]));
        }
        if (url.includes('/jobs') && init?.method === 'POST') {
          return Promise.resolve(
            jsonResponse(
              {
                id: 501,
                status: 'ASSIGNED',
                scheduledAt: null,
                createdAt: '2026-08-06T10:00:00.000Z',
                clientName: 'Иван Иванов',
                clientPhone: '+375291234567',
                clientAddress: 'ул. Ленина 1',
                installerName: 'Пётр Монтажников',
                installerEmail: 'installer@example.by',
              },
              201,
            ),
          );
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await screen.findByRole('option', { name: 'Пётр Монтажников' });
    const select = screen.getByLabelText('Монтажник');
    await user.selectOptions(select, '3');
    await user.click(screen.getByRole('button', { name: 'Создать заявку на монтаж' }));

    expect(await screen.findByText('Заявка на монтаж №501 создана.')).toBeInTheDocument();
  });

  it('не-MANAGER не видит форму создания заявки на монтаж', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'a@example.by', name: null, role: 'ADMIN', venue: null } }),
          );
        }
        if (url.includes('/quotes/5')) {
          return Promise.resolve(jsonResponse(quoteDetail));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await screen.findByText('Иван Иванов');
    expect(screen.queryByRole('button', { name: 'Создать заявку на монтаж' })).not.toBeInTheDocument();
  });
});

describe('<QuoteDetailPage> — статус КП', () => {
  function stubFetch(quote: unknown, onPatch?: (body: string) => void) {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: null, role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/decision') && init?.method === 'PATCH') {
          onPatch?.(String(init.body));
          return Promise.resolve(jsonResponse(quote));
        }
        if (url.includes('/quotes/5')) {
          return Promise.resolve(jsonResponse(quote));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );
  }

  it('показывает статус и когда клиент открыл ссылку', async () => {
    stubFetch(quoteDetail);

    renderPage();

    expect(await screen.findByText('Просмотрено')).toBeInTheDocument();
    expect(screen.getByText(/Клиент открыл/)).toBeInTheDocument();
  });

  it('менеджер отмечает согласие клиента', async () => {
    const user = userEvent.setup();
    let sent = '';
    stubFetch(quoteDetail, (body) => {
      sent = body;
    });

    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Клиент согласился' }));

    expect(JSON.parse(sent)).toEqual({ status: 'ACCEPTED' });
  });

  it('отказ требует причину и отправляет её', async () => {
    const user = userEvent.setup();
    let sent = '';
    stubFetch(quoteDetail, (body) => {
      sent = body;
    });

    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Отметить отказ' }));

    const save = screen.getByRole('button', { name: 'Сохранить отказ' });
    expect(save).toBeDisabled();

    await user.type(screen.getByLabelText('Причина отказа'), 'Дорого');
    await user.click(save);

    expect(JSON.parse(sent)).toEqual({ status: 'DECLINED', declineReason: 'Дорого' });
  });

  it('по отказанному КП показывает причину', async () => {
    stubFetch({ ...quoteDetail, status: 'DECLINED', declineReason: 'Взял у конкурента', decidedAt: '2026-08-03T10:00:00.000Z' });

    renderPage();

    expect(await screen.findByText('Отказ')).toBeInTheDocument();
    expect(screen.getByText(/Взял у конкурента/)).toBeInTheDocument();
  });
});
