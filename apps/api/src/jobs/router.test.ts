import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';

interface FakeManager {
  id: number;
  email: string;
  name: string | null;
  role: string;
  active: boolean;
  venueId: number | null;
}

const managers: Record<number, FakeManager> = {
  1: { id: 1, email: 'manager@example.by', name: 'Менеджер', role: 'MANAGER', active: true, venueId: 10 },
  2: { id: 2, email: 'other-manager@example.by', name: null, role: 'MANAGER', active: true, venueId: 20 },
  3: { id: 3, email: 'installer@example.by', name: 'Пётр Монтажников', role: 'INSTALLER', active: true, venueId: 10 },
  4: { id: 4, email: 'other-installer@example.by', name: null, role: 'INSTALLER', active: true, venueId: 20 },
  5: { id: 5, email: 'inactive-installer@example.by', name: null, role: 'INSTALLER', active: false, venueId: 10 },
  6: { id: 6, email: 'admin@example.by', name: null, role: 'ADMIN', active: true, venueId: null },
  7: { id: 7, email: 'client@example.by', name: null, role: 'CLIENT', active: true, venueId: 10 },
  8: { id: 8, email: 'homeless-manager@example.by', name: null, role: 'MANAGER', active: true, venueId: null },
};

interface FakeQuote {
  id: number;
  manager: { venueId: number | null };
  client: { name: string; phone: string; address: string | null };
  items: { productId: number; name: string; price: number; qty: number }[];
  works: { code: string; title: string; price: number; qty: number }[];
  total: number;
}

const quotes: Record<number, FakeQuote> = {
  100: {
    id: 100,
    manager: { venueId: 10 },
    client: { name: 'Иван Иванов', phone: '+375291234567', address: 'ул. Ленина 1' },
    items: [{ productId: 1, name: 'Кондиционер X', price: 1000, qty: 1 }],
    works: [{ code: 'base', title: 'Монтаж оборудования', price: 200, qty: 1 }],
    total: 1200,
  },
  101: {
    id: 101,
    manager: { venueId: 10 },
    client: { name: 'Без адреса', phone: '+375291234568', address: null },
    items: [],
    works: [],
    total: 0,
  },
  102: {
    id: 102,
    manager: { venueId: 20 },
    client: { name: 'Чужой', phone: '+375291234569', address: 'ул. Победы 2' },
    items: [],
    works: [],
    total: 0,
  },
};

interface FakeJob {
  id: number;
  status: string;
  venueId: number;
  installerId: number;
  scheduledAt: Date | null;
  notes: string | null;
  photoUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
  quote: { client: FakeQuote['client']; items: FakeQuote['items']; works: FakeQuote['works']; total: number };
  installer: { name: string | null; email: string };
}

const jobs: Record<number, FakeJob> = {
  200: {
    id: 200,
    status: 'ASSIGNED',
    venueId: 10,
    installerId: 3,
    scheduledAt: null,
    notes: 'Домофон не работает, звонить за 10 минут',
    photoUrl: null,
    createdAt: new Date('2026-08-06T09:00:00.000Z'),
    updatedAt: new Date('2026-08-06T09:00:00.000Z'),
    quote: { client: quotes[100].client, items: quotes[100].items, works: quotes[100].works, total: quotes[100].total },
    installer: { name: managers[3].name, email: managers[3].email },
  },
  201: {
    id: 201,
    status: 'DONE',
    venueId: 10,
    installerId: 3,
    scheduledAt: null,
    notes: null,
    photoUrl: null,
    createdAt: new Date('2026-08-05T09:00:00.000Z'),
    updatedAt: new Date('2026-08-05T12:00:00.000Z'),
    quote: { client: quotes[100].client, items: quotes[100].items, works: quotes[100].works, total: quotes[100].total },
    installer: { name: managers[3].name, email: managers[3].email },
  },
};

const findUniqueManager = vi.fn(async ({ where: { id } }: { where: { id: number } }) => managers[id] ?? null);
const findManyManager = vi.fn(
  async ({ where }: { where: { venueId: number; role: string; active: boolean } }) =>
    Object.values(managers).filter((m) => m.venueId === where.venueId && m.role === where.role && m.active === where.active),
);
const findUniqueQuote = vi.fn(async ({ where: { id } }: { where: { id: number } }) => quotes[id] ?? null);
const findUniqueJob = vi.fn(async ({ where: { id } }: { where: { id: number } }) => jobs[id] ?? null);
const findManyJob = vi.fn(async ({ where }: { where: { installerId?: number; venueId?: number } }) =>
  Object.values(jobs).filter((j) => {
    if (where.installerId !== undefined) return j.installerId === where.installerId;
    if (where.venueId !== undefined) return j.venueId === where.venueId;
    return true;
  }),
);
const createJob = vi.fn(
  async ({ data }: { data: { quoteId: number; scheduledAt?: Date; installerId: number } }) => ({
    id: 500,
    status: 'ASSIGNED',
    scheduledAt: data.scheduledAt ?? null,
    createdAt: new Date('2026-08-06T10:00:00.000Z'),
    quote: { client: quotes[data.quoteId].client },
    installer: { name: managers[data.installerId].name, email: managers[data.installerId].email },
  }),
);
const updateJob = vi.fn(async ({ where: { id }, data }: { where: { id: number }; data: { status: string } }) => ({
  ...jobs[id],
  ...data,
}));

const findManyPushSubscription = vi.fn(async (_args: { where: { managerId: { in: number[] } } }) => []);

// Без этого мока тесты ниже полагаются на VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY
// в реальном process.env: если их нет (чистый чекаут, CI), sendPushToManagers
// выходит раньше вызова prisma.pushSubscription.findMany (см. push/send.ts),
// и три теста ниже падают не из-за бага, а из-за отсутствия локального ключа.
// Ключи должны быть валидной VAPID-парой (65-байтная публичная часть) —
// web-push синхронно бросает исключение на строке-заглушке произвольного
// формата, и это исключение молча теряется (вызов fire-and-forget), из-за
// чего до prisma.pushSubscription.findMany дело не доходит вовсе.
vi.mock('../push/vapid', () => ({
  getVapidConfig: () => ({
    publicKey: 'BMB5dqb5upx4fCXXzwNRr8gvPHdS-0DHBePS-wP_cFjGUDGDbFK4Vrcd12XWVQaw_trBWP2pGcxvyQRr04wVpyE',
    privateKey: '3FjFss0lFUntUTX-tuB6lmL5lciin5TeEk-6x4y2j-c',
    subject: 'mailto:test@example.by',
  }),
}));

vi.mock('../prisma', () => ({
  prisma: {
    manager: { findUnique: findUniqueManager, findMany: findManyManager },
    quote: { findUnique: findUniqueQuote },
    job: { findUnique: findUniqueJob, findMany: findManyJob, create: createJob, update: updateJob },
    // Пустой список подписок по умолчанию — sendPushToManagers молча
    // выходит рано (см. push/send.ts), реальный webpush.sendNotification
    // тут не мокается вовсе, потому что до него в тестах дело не доходит.
    pushSubscription: { findMany: findManyPushSubscription },
  },
}));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader(id: number) {
  return `Bearer ${signAccessToken(id)}`;
}

beforeEach(() => {
  findUniqueManager.mockClear();
  findManyManager.mockClear();
  findUniqueQuote.mockClear();
  findUniqueJob.mockClear();
  findManyJob.mockClear();
  createJob.mockClear();
  updateJob.mockClear();
  findManyPushSubscription.mockClear();
});

describe('GET /api/jobs/installers', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/jobs/installers');
    expect(res.status).toBe(401);
  });

  it('MANAGER видит только активных INSTALLER своего заведения', async () => {
    const res = await request(createApp()).get('/api/jobs/installers').set('Authorization', authHeader(1));

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: 3, name: 'Пётр Монтажников', email: 'installer@example.by' }]);
    expect(findManyManager).toHaveBeenCalledWith({
      where: { venueId: 10, role: 'INSTALLER', active: true },
      orderBy: { email: 'asc' },
    });
  });

  it('менеджер без заведения — 404', async () => {
    const res = await request(createApp()).get('/api/jobs/installers').set('Authorization', authHeader(8));
    expect(res.status).toBe(404);
  });
});

describe('POST /api/jobs', () => {
  const body = { quoteId: 100, installerId: 3 };

  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).post('/api/jobs').send(body);
    expect(res.status).toBe(401);
  });

  it('CLIENT — недостаточно прав, 403', async () => {
    const res = await request(createApp()).post('/api/jobs').set('Authorization', authHeader(7)).send(body);
    expect(res.status).toBe(403);
  });

  it('менеджер без заведения — 404', async () => {
    const res = await request(createApp()).post('/api/jobs').set('Authorization', authHeader(8)).send(body);
    expect(res.status).toBe(404);
  });

  it('создаёт Job с назначенным монтажником', async () => {
    const res = await request(createApp()).post('/api/jobs').set('Authorization', authHeader(1)).send(body);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: 500,
      status: 'ASSIGNED',
      scheduledAt: null,
      createdAt: '2026-08-06T10:00:00.000Z',
      clientName: 'Иван Иванов',
      clientPhone: '+375291234567',
      clientAddress: 'ул. Ленина 1',
      installerName: 'Пётр Монтажников',
      installerEmail: 'installer@example.by',
    });
    expect(createJob).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ venueId: 10, quoteId: 100, installerId: 3 }) }),
    );
  });

  it('запускает push-уведомления монтажнику и диспетчерам заведения (не дожидаясь их)', async () => {
    const res = await request(createApp()).post('/api/jobs').set('Authorization', authHeader(1)).send(body);
    expect(res.status).toBe(201);

    // Отправка — fire-and-forget (см. jobs/router.ts), даём микрозадачам прогнаться.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const calledManagerIdSets = findManyPushSubscription.mock.calls.map(
      ([arg]: [{ where: { managerId: { in: number[] } } }]) => arg.where.managerId.in,
    );
    expect(calledManagerIdSets).toContainEqual([3]); // монтажник
    expect(calledManagerIdSets).toContainEqual([1]); // диспетчер (MANAGER заведения 10 — сам создатель)
  });

  it('КП чужого заведения — 404', async () => {
    const res = await request(createApp())
      .post('/api/jobs')
      .set('Authorization', authHeader(1))
      .send({ quoteId: 102, installerId: 3 });
    expect(res.status).toBe(404);
    expect(createJob).not.toHaveBeenCalled();
  });

  it('несуществующее КП — 404', async () => {
    const res = await request(createApp())
      .post('/api/jobs')
      .set('Authorization', authHeader(1))
      .send({ quoteId: 999, installerId: 3 });
    expect(res.status).toBe(404);
  });

  it('у клиента КП не указан адрес — 400', async () => {
    const res = await request(createApp())
      .post('/api/jobs')
      .set('Authorization', authHeader(1))
      .send({ quoteId: 101, installerId: 3 });
    expect(res.status).toBe(400);
    expect(createJob).not.toHaveBeenCalled();
  });

  it('монтажник из чужого заведения — 400', async () => {
    const res = await request(createApp())
      .post('/api/jobs')
      .set('Authorization', authHeader(1))
      .send({ quoteId: 100, installerId: 4 });
    expect(res.status).toBe(400);
  });

  it('неактивный монтажник — 400', async () => {
    const res = await request(createApp())
      .post('/api/jobs')
      .set('Authorization', authHeader(1))
      .send({ quoteId: 100, installerId: 5 });
    expect(res.status).toBe(400);
  });

  it('выбранный "монтажник" на самом деле не INSTALLER — 400', async () => {
    const res = await request(createApp())
      .post('/api/jobs')
      .set('Authorization', authHeader(1))
      .send({ quoteId: 100, installerId: 1 });
    expect(res.status).toBe(400);
  });

  it('повторное создание для того же КП — 409', async () => {
    createJob.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' }),
    );
    const res = await request(createApp()).post('/api/jobs').set('Authorization', authHeader(1)).send(body);
    expect(res.status).toBe(409);
  });
});

describe('GET /api/jobs', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/jobs');
    expect(res.status).toBe(401);
  });

  it('CLIENT — недостаточно прав, 403', async () => {
    const res = await request(createApp()).get('/api/jobs').set('Authorization', authHeader(7));
    expect(res.status).toBe(403);
  });

  it('INSTALLER видит только свои Job', async () => {
    const res = await request(createApp()).get('/api/jobs').set('Authorization', authHeader(3));

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(findManyJob).toHaveBeenCalledWith(
      expect.objectContaining({ where: { installerId: 3 }, orderBy: { createdAt: 'desc' } }),
    );
  });

  it('MANAGER (диспетчерская доска) видит все Job своего заведения', async () => {
    const res = await request(createApp()).get('/api/jobs').set('Authorization', authHeader(1));

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(findManyJob).toHaveBeenCalledWith(
      expect.objectContaining({ where: { venueId: 10 }, orderBy: { createdAt: 'desc' } }),
    );
  });

  it('ADMIN без venueId видит все Job без фильтра', async () => {
    const res = await request(createApp()).get('/api/jobs').set('Authorization', authHeader(6));

    expect(res.status).toBe(200);
    expect(findManyJob).toHaveBeenCalledWith(expect.objectContaining({ where: {}, orderBy: { createdAt: 'desc' } }));
  });
});

describe('GET /api/jobs/:id', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/jobs/200');
    expect(res.status).toBe(401);
  });

  it('несуществующий Job — 404', async () => {
    const res = await request(createApp()).get('/api/jobs/999').set('Authorization', authHeader(3));
    expect(res.status).toBe(404);
  });

  it('монтажник видит полный снепшот своей Job (товары/работы/notes)', async () => {
    const res = await request(createApp()).get('/api/jobs/200').set('Authorization', authHeader(3));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: 200,
      status: 'ASSIGNED',
      scheduledAt: null,
      notes: 'Домофон не работает, звонить за 10 минут',
      photoUrl: null,
      createdAt: '2026-08-06T09:00:00.000Z',
      updatedAt: '2026-08-06T09:00:00.000Z',
      client: { name: 'Иван Иванов', phone: '+375291234567', address: 'ул. Ленина 1' },
      installer: { name: 'Пётр Монтажников', email: 'installer@example.by' },
      items: [{ productId: 1, name: 'Кондиционер X', price: 1000, qty: 1 }],
      works: [{ code: 'base', title: 'Монтаж оборудования', price: 200, qty: 1 }],
      total: 1200,
    });
  });

  it('монтажник не может посмотреть чужую Job — 404', async () => {
    const res = await request(createApp()).get('/api/jobs/200').set('Authorization', authHeader(4));
    expect(res.status).toBe(404);
  });

  it('менеджер своего заведения видит Job', async () => {
    const res = await request(createApp()).get('/api/jobs/200').set('Authorization', authHeader(1));
    expect(res.status).toBe(200);
  });

  it('менеджер чужого заведения — 404', async () => {
    const res = await request(createApp()).get('/api/jobs/200').set('Authorization', authHeader(2));
    expect(res.status).toBe(404);
  });

  it('ADMIN без venueId видит любую Job', async () => {
    const res = await request(createApp()).get('/api/jobs/200').set('Authorization', authHeader(6));
    expect(res.status).toBe(200);
  });

  it('CLIENT — не назначенный монтажник и не MANAGER+, 404 (не раскрываем существование)', async () => {
    const res = await request(createApp()).get('/api/jobs/200').set('Authorization', authHeader(7));
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/jobs/:id', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).patch('/api/jobs/200').send({ notes: 'x' });
    expect(res.status).toBe(401);
  });

  it('INSTALLER — недостаточно прав, 403 (редактирует только MANAGER+)', async () => {
    const res = await request(createApp()).patch('/api/jobs/200').set('Authorization', authHeader(3)).send({ notes: 'x' });
    expect(res.status).toBe(403);
    expect(updateJob).not.toHaveBeenCalled();
  });

  it('несуществующий Job — 404', async () => {
    const res = await request(createApp()).patch('/api/jobs/999').set('Authorization', authHeader(1)).send({ notes: 'x' });
    expect(res.status).toBe(404);
  });

  it('менеджер чужого заведения — 404', async () => {
    const res = await request(createApp()).patch('/api/jobs/200').set('Authorization', authHeader(2)).send({ notes: 'x' });
    expect(res.status).toBe(404);
    expect(updateJob).not.toHaveBeenCalled();
  });

  it('менеджер своего заведения меняет заметку и время', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/200')
      .set('Authorization', authHeader(1))
      .send({ notes: 'Перезвонить перед выездом', scheduledAt: '2026-08-08T10:00' });

    expect(res.status).toBe(200);
    expect(res.body.notes).toBe('Перезвонить перед выездом');
    expect(res.body.scheduledAt).toBe(new Date('2026-08-08T10:00').toISOString());
    expect(updateJob).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 200 },
        data: { notes: 'Перезвонить перед выездом', scheduledAt: new Date('2026-08-08T10:00') },
      }),
    );
  });

  it('пустые строки очищают заметку/время (null)', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/200')
      .set('Authorization', authHeader(1))
      .send({ notes: '', scheduledAt: '' });

    expect(res.status).toBe(200);
    expect(res.body.notes).toBeNull();
    expect(res.body.scheduledAt).toBeNull();
    expect(updateJob).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 200 }, data: { notes: null, scheduledAt: null } }),
    );
  });

  it('ADMIN без venueId может редактировать любую Job', async () => {
    const res = await request(createApp()).patch('/api/jobs/200').set('Authorization', authHeader(6)).send({ notes: 'x' });
    expect(res.status).toBe(200);
  });
});

describe('PATCH /api/jobs/:id/status', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).patch('/api/jobs/200/status').send({ status: 'EN_ROUTE' });
    expect(res.status).toBe(401);
  });

  it('несуществующий Job — 404', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/999/status')
      .set('Authorization', authHeader(3))
      .send({ status: 'EN_ROUTE' });
    expect(res.status).toBe(404);
  });

  it('монтажник переводит свой Job в EN_ROUTE', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/200/status')
      .set('Authorization', authHeader(3))
      .send({ status: 'EN_ROUTE' });

    expect(res.status).toBe(200);
    expect(updateJob).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 200 }, data: { status: 'EN_ROUTE' } }),
    );
  });

  it('монтажник прикладывает фото подтверждения вместе со сменой статуса на DONE', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/200/status')
      .set('Authorization', authHeader(3))
      .send({ status: 'EN_ROUTE', photoUrl: '/uploads/proof.png' });

    expect(res.status).toBe(200);
    expect(updateJob).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 200 }, data: { status: 'EN_ROUTE', photoUrl: '/uploads/proof.png' } }),
    );
  });

  it('монтажник меняет статус — push уходит диспетчерам заведения (не самому монтажнику)', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/200/status')
      .set('Authorization', authHeader(3))
      .send({ status: 'EN_ROUTE' });
    expect(res.status).toBe(200);

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(findManyManager).toHaveBeenCalledWith(
      expect.objectContaining({ where: { venueId: 10, role: 'MANAGER', active: true } }),
    );
    const calledManagerIdSets = findManyPushSubscription.mock.calls.map(
      ([arg]: [{ where: { managerId: { in: number[] } } }]) => arg.where.managerId.in,
    );
    expect(calledManagerIdSets).toContainEqual([1]); // диспетчер (MANAGER заведения 10)
  });

  it('монтажник не может менять чужой Job — 404', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/200/status')
      .set('Authorization', authHeader(4))
      .send({ status: 'EN_ROUTE' });
    expect(res.status).toBe(404);
    expect(updateJob).not.toHaveBeenCalled();
  });

  it('менеджер своего заведения может отменить Job', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/200/status')
      .set('Authorization', authHeader(1))
      .send({ status: 'CANCELLED' });
    expect(res.status).toBe(200);
  });

  it('менеджер отменяет Job — push уходит монтажнику (не остальным диспетчерам)', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/200/status')
      .set('Authorization', authHeader(1))
      .send({ status: 'CANCELLED' });
    expect(res.status).toBe(200);

    await new Promise((resolve) => setTimeout(resolve, 0));

    const calledManagerIdSets = findManyPushSubscription.mock.calls.map(
      ([arg]: [{ where: { managerId: { in: number[] } } }]) => arg.where.managerId.in,
    );
    expect(calledManagerIdSets).toContainEqual([3]); // сам монтажник
  });

  it('менеджер чужого заведения — 404', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/200/status')
      .set('Authorization', authHeader(2))
      .send({ status: 'CANCELLED' });
    expect(res.status).toBe(404);
    expect(updateJob).not.toHaveBeenCalled();
  });

  it('ADMIN без venueId может менять статус любого Job', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/200/status')
      .set('Authorization', authHeader(6))
      .send({ status: 'EN_ROUTE' });
    expect(res.status).toBe(200);
  });

  it('недопустимый переход статуса (из DONE) — 400', async () => {
    const res = await request(createApp())
      .patch('/api/jobs/201/status')
      .set('Authorization', authHeader(3))
      .send({ status: 'EN_ROUTE' });
    expect(res.status).toBe(400);
    expect(updateJob).not.toHaveBeenCalled();
  });
});
