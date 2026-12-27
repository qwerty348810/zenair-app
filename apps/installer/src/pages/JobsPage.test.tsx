import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import JobsPage from './JobsPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

// jsdom не реализует ServiceWorker/PushManager — эмулируем минимум, нужный
// lib/push.ts, чтобы проверить сам поток (подписка/отписка), не полагаясь
// на реальный браузерный API. alreadySubscribed=true — getSubscription()
// сразу отдаёт существующую подписку (сценарий «выключить», без клика на
// «включить» перед этим).
function stubPushSupport(alreadySubscribed = false) {
  const mockSubscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/xyz',
    unsubscribe: vi.fn().mockResolvedValue(true),
    toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/xyz', keys: { p256dh: 'p256dh-key', auth: 'auth-key' } }),
  };
  const registration = {
    pushManager: {
      getSubscription: vi.fn().mockResolvedValue(alreadySubscribed ? mockSubscription : null),
      subscribe: vi.fn().mockResolvedValue(mockSubscription),
    },
  };
  Object.defineProperty(window.navigator, 'serviceWorker', {
    value: { register: vi.fn().mockResolvedValue(registration), getRegistration: vi.fn().mockResolvedValue(registration) },
    configurable: true,
  });
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { requestPermission: vi.fn().mockResolvedValue('granted') });
  return mockSubscription;
}

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <JobsPage />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const assignedJob = {
  id: 200,
  status: 'ASSIGNED',
  scheduledAt: null,
  createdAt: '2026-08-06T09:00:00.000Z',
  clientName: 'Иван Иванов',
  clientPhone: '+375291234567',
  clientAddress: 'ул. Ленина 1',
  installerName: 'Пётр Монтажников',
  installerEmail: 'i@example.by',
};

const assignedJobDetail = {
  id: 200,
  status: 'ASSIGNED',
  scheduledAt: '2026-08-07T14:00:00.000Z',
  notes: 'Домофон не работает, звонить за 10 минут',
  photoUrl: null,
  createdAt: '2026-08-06T09:00:00.000Z',
  updatedAt: '2026-08-06T09:00:00.000Z',
  client: { name: 'Иван Иванов', phone: '+375291234567', address: 'ул. Ленина 1' },
  installer: { name: 'Пётр Монтажников', email: 'i@example.by' },
  items: [{ productId: 1, name: 'Кондиционер X', price: 1000, qty: 1 }],
  works: [{ code: 'base', title: 'Монтаж оборудования', price: 200, qty: 1 }],
  total: 1200,
};

const doneJob = { ...assignedJob, id: 201, status: 'DONE' };

const onSiteJob = { ...assignedJob, id: 202, status: 'ON_SITE' };
const onSiteJobDetail = { ...assignedJobDetail, id: 202, status: 'ON_SITE' };

describe('<JobsPage>', () => {
  it('ссылка «на карте» ведёт на Google Maps с адресом заявки', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 3, email: 'i@example.by', name: 'Пётр', role: 'INSTALLER', venue: null } }),
          );
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([assignedJob]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    const link = await screen.findByRole('link', { name: '(на карте)' });
    expect(link).toHaveAttribute('href', expect.stringContaining('google.com/maps/search'));
    expect(link).toHaveAttribute('href', expect.stringContaining(encodeURIComponent('ул. Ленина 1')));
  });

  it('«Активные» отсортированы по ближайшему scheduledAt, без даты — в конец', async () => {
    const soonJob = { ...assignedJob, id: 210, clientName: 'Скоро Клиент', scheduledAt: '2026-08-08T09:00:00.000Z' };
    const laterJob = { ...assignedJob, id: 211, clientName: 'Позже Клиент', scheduledAt: '2026-08-15T09:00:00.000Z' };
    const noDateJob = { ...assignedJob, id: 212, clientName: 'Без даты Клиент', scheduledAt: null };

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 3, email: 'i@example.by', name: 'Пётр', role: 'INSTALLER', venue: null } }),
          );
        }
        if (url.includes('/jobs')) {
          // Специально не в порядке срочности — бэк отдаёт по createdAt desc, не по scheduledAt.
          return Promise.resolve(jsonResponse([laterJob, noDateJob, soonJob]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    const articles = await screen.findAllByRole('article');
    const order = articles.map((a) => {
      if (a.textContent?.includes('Скоро Клиент')) return 'soon';
      if (a.textContent?.includes('Позже Клиент')) return 'later';
      if (a.textContent?.includes('Без даты Клиент')) return 'noDate';
      return 'unknown';
    });
    expect(order).toEqual(['soon', 'later', 'noDate']);
  });

  it('вкладки разделяют активные и завершённые заявки', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 3, email: 'i@example.by', name: 'Пётр', role: 'INSTALLER', venue: null } }),
          );
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([assignedJob, doneJob]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    expect(await screen.findByRole('button', { name: 'Активные (1)' })).toBeInTheDocument();
    expect(screen.getByText('Иван Иванов')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Завершённые (1)' }));
    expect(screen.getByText('Завершено')).toBeInTheDocument();
    expect(screen.queryByText('Назначено')).not.toBeInTheDocument();
  });

  it('«Завершить» без фото просто меняет статус на DONE', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 3, email: 'i@example.by', name: 'Пётр', role: 'INSTALLER', venue: null } }),
          );
        }
        if (url.includes('/jobs/202/status') && init?.method === 'PATCH') {
          const body = JSON.parse(init.body as string) as { status: string; photoUrl?: string };
          expect(body.photoUrl).toBeUndefined();
          return Promise.resolve(jsonResponse({ ...onSiteJob, status: 'DONE' }));
        }
        if (url.includes('/jobs/202')) {
          return Promise.resolve(jsonResponse(onSiteJobDetail));
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([onSiteJob]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await user.click(await screen.findByText('Иван Иванов'));
    // Кнопка «Завершить» есть и на карточке за модалкой, и внутри неё — берём вторую (модальную).
    const buttons = await screen.findAllByRole('button', { name: 'Завершить' });
    await user.click(buttons[buttons.length - 1]);

    expect(await screen.findByText('Завершено')).toBeInTheDocument();
  });

  it('«Завершить» с прикреплённым фото загружает его и передаёт photoUrl', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 3, email: 'i@example.by', name: 'Пётр', role: 'INSTALLER', venue: null } }),
          );
        }
        if (url.includes('/images/upload') && init?.method === 'POST') {
          return Promise.resolve(jsonResponse({ url: '/uploads/proof.png' }));
        }
        if (url.includes('/jobs/202/status') && init?.method === 'PATCH') {
          const body = JSON.parse(init.body as string) as { status: string; photoUrl?: string };
          expect(body.photoUrl).toBe('/uploads/proof.png');
          return Promise.resolve(jsonResponse({ ...onSiteJob, status: 'DONE' }));
        }
        if (url.includes('/jobs/202')) {
          return Promise.resolve(jsonResponse(onSiteJobDetail));
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([onSiteJob]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await user.click(await screen.findByText('Иван Иванов'));
    const file = new File(['фейковые байты'], 'proof.png', { type: 'image/png' });
    await user.upload(await screen.findByLabelText('Фото подтверждения (необязательно)'), file);
    const buttons = screen.getAllByRole('button', { name: 'Завершить' });
    await user.click(buttons[buttons.length - 1]);

    expect(await screen.findByAltText('Фото монтажа')).toHaveAttribute('src', '/uploads/proof.png');
  });

  it('показывает список назначенных заявок', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({
              accessToken: 'token',
              manager: { id: 3, email: 'i@example.by', name: 'Пётр Монтажников', role: 'INSTALLER', venue: null },
            }),
          );
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([assignedJob]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    expect(await screen.findByText('Иван Иванов')).toBeInTheDocument();
    expect(screen.getByText('ул. Ленина 1')).toBeInTheDocument();
    expect(screen.getByText('Назначено')).toBeInTheDocument();
  });

  it('заявка с прошедшим scheduledAt и незавершённым статусом помечается «Просрочено»', async () => {
    const overdueJob = { ...assignedJob, scheduledAt: '2020-01-01T00:00:00.000Z' };
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({
              accessToken: 'token',
              manager: { id: 3, email: 'i@example.by', name: 'Пётр Монтажников', role: 'INSTALLER', venue: null },
            }),
          );
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([overdueJob]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    expect(await screen.findByText('Просрочено')).toBeInTheDocument();
  });

  it('без scheduledAt заявка не помечается «Просрочено», даже в статусе ASSIGNED', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({
              accessToken: 'token',
              manager: { id: 3, email: 'i@example.by', name: 'Пётр Монтажников', role: 'INSTALLER', venue: null },
            }),
          );
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([assignedJob]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await screen.findByText('Иван Иванов');
    expect(screen.queryByText('Просрочено')).not.toBeInTheDocument();
  });

  it('кнопка «Выехал» переводит заявку в EN_ROUTE', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({
              accessToken: 'token',
              manager: { id: 3, email: 'i@example.by', name: 'Пётр Монтажников', role: 'INSTALLER', venue: null },
            }),
          );
        }
        if (url.includes('/jobs/200/status') && init?.method === 'PATCH') {
          return Promise.resolve(jsonResponse({ ...assignedJob, status: 'EN_ROUTE' }));
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([assignedJob]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Выехал' }));

    expect(await screen.findByText('В пути')).toBeInTheDocument();
  });

  it('клик по карточке открывает модалку с составом заявки, без кнопки «Отменить»', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({
              accessToken: 'token',
              manager: { id: 3, email: 'i@example.by', name: 'Пётр Монтажников', role: 'INSTALLER', venue: null },
            }),
          );
        }
        if (url.includes('/jobs/200')) {
          return Promise.resolve(jsonResponse(assignedJobDetail));
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([assignedJob]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await user.click(await screen.findByText('Иван Иванов'));

    expect(await screen.findByText('Кондиционер X × 1')).toBeInTheDocument();
    expect(screen.getByText('Монтаж оборудования × 1')).toBeInTheDocument();
    expect(screen.getByText('1200 BYN')).toBeInTheDocument();
    expect(screen.getByText('Домофон не работает, звонить за 10 минут')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отменить заявку' })).not.toBeInTheDocument();
  });

  it('«Включить уведомления» подписывает на push и шлёт подписку на бэк', async () => {
    stubPushSupport();
    const user = userEvent.setup();
    let subscribeBody: unknown = null;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 3, email: 'i@example.by', name: 'Пётр', role: 'INSTALLER', venue: null } }),
          );
        }
        if (url.includes('/push/vapid-public-key')) {
          return Promise.resolve(jsonResponse({ publicKey: 'test-public-key' }));
        }
        if (url.includes('/push/subscribe') && init?.method === 'POST') {
          subscribeBody = JSON.parse(init.body as string);
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Включить уведомления' }));

    expect(await screen.findByRole('button', { name: 'Уведомления включены — выключить' })).toBeInTheDocument();
    expect(subscribeBody).toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/xyz', keys: { p256dh: 'p256dh-key', auth: 'auth-key' } });
  });

  it('«Уведомления включены — выключить» отписывает у браузера и на бэке', async () => {
    const mockSubscription = stubPushSupport(true);
    const user = userEvent.setup();
    let deleteBody: unknown = null;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 3, email: 'i@example.by', name: 'Пётр', role: 'INSTALLER', venue: null } }),
          );
        }
        if (url.includes('/push/subscribe') && init?.method === 'DELETE') {
          deleteBody = JSON.parse(init.body as string);
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        if (url.includes('/jobs')) {
          return Promise.resolve(jsonResponse([]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Уведомления включены — выключить' }));

    expect(await screen.findByRole('button', { name: 'Включить уведомления' })).toBeInTheDocument();
    expect(mockSubscription.unsubscribe).toHaveBeenCalled();
    expect(deleteBody).toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/xyz' });
  });
});
