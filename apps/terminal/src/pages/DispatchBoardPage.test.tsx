import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import DispatchBoardPage from './DispatchBoardPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

// jsdom не реализует ServiceWorker/PushManager — эмулируем минимум, нужный
// lib/push.ts (тот же приём, что в apps/installer). alreadySubscribed=true —
// getSubscription() сразу отдаёт существующую подписку (сценарий «выключить»).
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
        <DispatchBoardPage venueName="ZenAir Центр" />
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
  installerEmail: 'p@example.by',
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
  installer: { name: 'Пётр Монтажников', email: 'p@example.by' },
  items: [{ productId: 1, name: 'Кондиционер X', price: 1000, qty: 1 }],
  works: [{ code: 'base', title: 'Монтаж оборудования', price: 200, qty: 1 }],
  total: 1200,
};

function stubFetch(managerRole: string) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url.includes('/auth/refresh')) {
      return Promise.resolve(
        jsonResponse({
          accessToken: 'token',
          manager: { id: 1, email: 'm@example.by', name: 'Менеджер', role: managerRole, venue: null },
        }),
      );
    }
    if (url.includes('/jobs/200/status')) {
      return Promise.resolve(jsonResponse({ ...assignedJob, status: 'EN_ROUTE' }));
    }
    if (url.includes('/jobs/200') && init?.method === 'PATCH') {
      const body = JSON.parse(init.body as string) as { notes: string; scheduledAt: string };
      return Promise.resolve(
        jsonResponse({
          ...assignedJobDetail,
          notes: body.notes.trim() || null,
          scheduledAt: body.scheduledAt.trim() ? new Date(body.scheduledAt).toISOString() : null,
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
  });
  vi.stubGlobal('fetch', fetchMock);
}

describe('<DispatchBoardPage> — модалка деталей Job', () => {
  it('MANAGER: клик по карточке открывает модалку с составом заявки и кнопкой «Отменить»', async () => {
    stubFetch('MANAGER');
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByText('Иван Иванов'));

    expect(await screen.findByText('Кондиционер X × 1')).toBeInTheDocument();
    expect(screen.getByText('Монтаж оборудования × 1')).toBeInTheDocument();
    expect(screen.getByText('1200 BYN')).toBeInTheDocument();
    expect(screen.getByText('Домофон не работает, звонить за 10 минут')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отменить заявку' })).toBeInTheDocument();
  });

  it('INSTALLER: модалка без кнопки «Отменить» и без «Изменить»', async () => {
    stubFetch('INSTALLER');
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByText('Иван Иванов'));

    expect(await screen.findByText('Кондиционер X × 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отменить заявку' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Изменить' })).not.toBeInTheDocument();
  });

  it('MANAGER: правит заметку через «Изменить», сохранение обновляет модалку', async () => {
    stubFetch('MANAGER');
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByText('Иван Иванов'));
    await user.click(await screen.findByRole('button', { name: 'Изменить' }));

    const notesField = screen.getByLabelText('Заметка');
    await user.clear(notesField);
    await user.type(notesField, 'Ключи у соседа, кв. 5');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Ключи у соседа, кв. 5')).toBeInTheDocument();
    expect(screen.queryByText('Домофон не работает, звонить за 10 минут')).not.toBeInTheDocument();
  });

  it('кнопка «Выехал» на карточке не открывает модалку (stopPropagation)', async () => {
    stubFetch('MANAGER');
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Выехал' }));

    expect(screen.queryByText('Заявка на монтаж')).not.toBeInTheDocument();
  });

  it('заявка с прошедшим scheduledAt и незавершённым статусом помечается «Просрочено»', async () => {
    const overdueJob = { ...assignedJob, scheduledAt: '2020-01-01T00:00:00.000Z' };
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: 'Менеджер', role: 'MANAGER', venue: null } }),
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

  it('без scheduledAt заявка не помечается «Просрочено»', async () => {
    stubFetch('MANAGER');
    renderPage();

    await screen.findByText('Иван Иванов');
    expect(screen.queryByText('Просрочено')).not.toBeInTheDocument();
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
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: 'Менеджер', role: 'MANAGER', venue: null } }),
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
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: 'Менеджер', role: 'MANAGER', venue: null } }),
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

  it('без включения звука новый Job на опросе не ломает доску', async () => {
    class FakeAudioContext {
      state = 'running';
      currentTime = 0;
      resume() {
        return Promise.resolve();
      }
      createGain() {
        return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() };
      }
      createOscillator() {
        return { type: '', frequency: { value: 0 }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
      }
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);
    stubFetch('MANAGER');
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <DispatchBoardPage venueName="ZenAir Центр" />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await screen.findByText('Иван Иванов');
    expect(screen.getByRole('button', { name: 'Включить звук' })).toBeInTheDocument();

    const newJob = { ...assignedJob, id: 201, clientName: 'Новый клиент' };
    queryClient.setQueryData(['jobs'], [assignedJob, newJob]);

    expect(await screen.findByText('Новый клиент')).toBeInTheDocument();
  });

  it('доска отсортирована по ближайшему scheduledAt, завершённые/отменённые — в конце', async () => {
    const soonJob = { ...assignedJob, id: 210, clientName: 'Скоро Клиент', scheduledAt: '2026-08-08T09:00:00.000Z' };
    const laterJob = { ...assignedJob, id: 211, clientName: 'Позже Клиент', scheduledAt: '2026-08-15T09:00:00.000Z' };
    const doneJob = { ...assignedJob, id: 212, clientName: 'Завершённый Клиент', status: 'DONE', scheduledAt: '2026-08-01T09:00:00.000Z' };

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'm@example.by', name: 'Менеджер', role: 'MANAGER', venue: null } }),
          );
        }
        if (url.includes('/jobs')) {
          // Специально не в порядке срочности — бэк отдаёт по createdAt desc.
          return Promise.resolve(jsonResponse([doneJob, laterJob, soonJob]));
        }
        return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
      }),
    );

    renderPage();

    const articles = await screen.findAllByRole('article');
    const order = articles.map((a) => {
      if (a.textContent?.includes('Скоро Клиент')) return 'soon';
      if (a.textContent?.includes('Позже Клиент')) return 'later';
      if (a.textContent?.includes('Завершённый Клиент')) return 'done';
      return 'unknown';
    });
    expect(order).toEqual(['soon', 'later', 'done']);
  });

  it('«Включить звук» переключается, и новый Job на опросе играет сигнал', async () => {
    const startSpy = vi.fn();
    class FakeAudioContext {
      state = 'running';
      currentTime = 0;
      resume() {
        return Promise.resolve();
      }
      createGain() {
        return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() };
      }
      createOscillator() {
        return { type: '', frequency: { value: 0 }, connect: vi.fn(), start: startSpy, stop: vi.fn() };
      }
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);
    stubFetch('MANAGER');
    const user = userEvent.setup();
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <DispatchBoardPage venueName="ZenAir Центр" />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await screen.findByText('Иван Иванов');
    await user.click(screen.getByRole('button', { name: 'Включить звук' }));
    expect(screen.getByRole('button', { name: 'Звук: включён' })).toBeInTheDocument();

    const newJob = { ...assignedJob, id: 201, clientName: 'Новый клиент' };
    queryClient.setQueryData(['jobs'], [assignedJob, newJob]);

    await screen.findByText('Новый клиент');
    expect(startSpy).toHaveBeenCalled();
  });

  it('новый Job помечается бейджем «Новое», который пропадает при открытии карточки', async () => {
    stubFetch('MANAGER');
    const user = userEvent.setup();
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <DispatchBoardPage venueName="ZenAir Центр" />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await screen.findByText('Иван Иванов');
    expect(screen.queryByText('Новое')).not.toBeInTheDocument();

    const newJob = { ...assignedJob, id: 201, clientName: 'Новый клиент' };
    queryClient.setQueryData(['jobs'], [assignedJob, newJob]);

    await screen.findByText('Новый клиент');
    expect(screen.getByText('Новое')).toBeInTheDocument();

    await user.click(screen.getByText('Новый клиент'));
    expect(screen.queryByText('Новое')).not.toBeInTheDocument();
  });
});
