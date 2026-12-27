import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const validBody = {
  client: { name: 'Иван Иванов', phone: '+375291234567' },
  items: [{ productId: 1, name: 'Gree Amber Prestige GWH09YE', price: 1350, qty: 1 }],
  works: [{ code: 'install_base', title: 'Монтаж оборудования', price: 450, qty: 1 }],
  discount: 10,
  prepayment: 50,
  guarantee: 36,
  delivery: 3,
  dayWorks: 7,
  total: 1665,
};

const venue = { id: 10, name: 'ZenAir', logoUrl: null, phone: '+375 (29) 855-55-96', address: null };
type FakeManagerWithVenue = { id: number; venueId: number | null; venue: typeof venue | null };
const findUniqueManager = vi.fn(async (): Promise<FakeManagerWithVenue> => ({ id: 7, venueId: 10, venue }));
const createCustomer = vi.fn(async () => ({ id: 42 }));
const findFirstCustomer = vi.fn(async () => null as { id: number } | null);
const refreshCustomer = vi.fn(async () => {});
const createQuote = vi.fn(
  async ({ data }: { data: { total: number; clientId: number; publicToken?: string } }) => ({
    id: 1,
    clientId: data.clientId,
    total: data.total,
    createdAt: new Date('2026-08-01T00:00:00.000Z'),
    publicToken: data.publicToken ?? null,
  }),
);
const findManyQuote = vi.fn(async () => [
  {
    id: 2,
    total: 1800,
    createdAt: new Date('2026-08-02T00:00:00.000Z'),
    client: { name: 'Иван Иванов', phone: '+375291234567' },
    manager: { name: 'Пётр', email: 'p@example.by' },
    status: 'VIEWED',
  },
]);

const quoteDetailRecord = {
  id: 2,
  createdAt: new Date('2026-08-02T00:00:00.000Z'),
  items: [{ productId: 1, name: 'Gree Amber Prestige GWH09YE', price: 1350, qty: 1, imageUrl: null, attributes: {} }],
  works: [{ code: 'install_base', title: 'Монтаж оборудования', price: 450, qty: 1, isBase: true }],
  discount: 10,
  prepayment: 50,
  guarantee: 36,
  delivery: 3,
  dayWorks: 7,
  total: 1800,
  venueName: 'ZenAir',
  venueLogoUrl: null,
  venuePhone: '+375 (29) 855-55-96',
  venueAddress: null,
  client: { name: 'Иван Иванов', phone: '+375291234567', address: null, notes: null },
  manager: { name: 'Пётр', email: 'p@example.by', venueId: 10 },
  publicToken: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
  status: 'SENT' as string,
  viewedAt: null as Date | null,
  decidedAt: null as Date | null,
  declineReason: null as string | null,
};
const findUniqueQuote = vi.fn(async () => quoteDetailRecord as (typeof quoteDetailRecord) | null);
const setDecision = vi.fn(async () => {});

vi.mock('../prisma', () => ({
  prisma: {
    manager: { findUnique: findUniqueManager },
    customer: { create: createCustomer, findFirst: findFirstCustomer },
    quote: { create: createQuote, findMany: findManyQuote, findUnique: findUniqueQuote },
  },
}));

vi.mock('../rawDb', () => ({ rawSetQuoteDecision: setDecision, rawRefreshCustomer: refreshCustomer }));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader() {
  return `Bearer ${signAccessToken(7)}`;
}

describe('POST /api/quotes', () => {
  beforeEach(() => {
    // Счётчики вызовов не сбрасываются между тестами автоматически (нет
    // глобального clearMocks в vitest.config) — без этого тест «без
    // привязки к заведению» видит createCustomer уже вызванным предыдущим
    // тестом. mockClear (не mockReset) — сохраняет базовые реализации
    // vi.fn(...) выше, чистит только историю вызовов.
    findUniqueManager.mockClear();
    createCustomer.mockClear();
    createQuote.mockClear();
    findFirstCustomer.mockClear();
    findFirstCustomer.mockResolvedValue(null);
    refreshCustomer.mockClear();
  });

  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).post('/api/quotes').send(validBody);
    expect(res.status).toBe(401);
  });

  it('создаёт КП с валидным телом', async () => {
    const res = await request(createApp()).post('/api/quotes').set('Authorization', authHeader()).send(validBody);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: 1, clientId: 42, total: 1665, createdAt: '2026-08-01T00:00:00.000Z' });
    // Токен публичной ссылки выдаётся сразу при создании — менеджеру не
    // нужно отдельное действие «включить ссылку» (см. Quote.publicToken).
    expect(res.body.publicToken).toMatch(/^[0-9a-f]{32}$/);
    expect(createCustomer).toHaveBeenCalledWith({
      data: expect.objectContaining({ ...validBody.client, phoneKey: '291234567' }),
    });
    expect(createQuote).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          managerId: 7,
          clientId: 42,
          total: 1665,
          venueName: 'ZenAir',
          venueLogoUrl: null,
          venuePhone: '+375 (29) 855-55-96',
          venueAddress: null,
        }),
      }),
    );
  });

  it('без привязки менеджера к заведению (ADMIN/SUPER_ADMIN) создаёт КП с дефолтными данными ZenAir', async () => {
    findUniqueManager.mockResolvedValueOnce({ id: 7, venueId: null, venue: null });

    const res = await request(createApp()).post('/api/quotes').set('Authorization', authHeader()).send(validBody);

    expect(res.status).toBe(201);
    expect(createQuote).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          venueName: 'ZenAir',
          venueLogoUrl: null,
          venuePhone: '+375 (29) 855-55-96',
          venueAddress: null,
        }),
      }),
    );
  });

  it('заметка о клиенте попадает в Customer вместе с остальными полями', async () => {
    const body = { ...validBody, client: { ...validBody.client, notes: 'Просил перезвонить после 18:00' } };
    const res = await request(createApp()).post('/api/quotes').set('Authorization', authHeader()).send(body);

    expect(res.status).toBe(201);
    expect(createCustomer).toHaveBeenCalledWith({ data: expect.objectContaining(body.client) });
  });

  it('повторное обращение того же телефона не заводит второго клиента', async () => {
    findFirstCustomer.mockResolvedValueOnce({ id: 42 });

    const res = await request(createApp()).post('/api/quotes').set('Authorization', authHeader()).send(validBody);

    expect(res.status).toBe(201);
    expect(createCustomer).not.toHaveBeenCalled();
    // Ищем именно по нормализованному телефону и только среди клиентов,
    // у которых уже есть КП этого заведения.
    expect(findFirstCustomer).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          phoneKey: '291234567',
          quotes: { some: { manager: { venueId: 10 } } },
        }),
      }),
    );
    expect(refreshCustomer).toHaveBeenCalledWith(42, expect.objectContaining({ name: 'Иван Иванов' }));
  });

  it('телефон в другом формате узнаёт того же клиента', async () => {
    findFirstCustomer.mockResolvedValueOnce({ id: 42 });

    await request(createApp())
      .post('/api/quotes')
      .set('Authorization', authHeader())
      .send({ ...validBody, client: { ...validBody.client, phone: '8 (029) 123-45-67' } });

    expect(findFirstCustomer).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ phoneKey: '291234567' }) }),
    );
  });

  it('отклоняет тело без товаров', async () => {
    const res = await request(createApp())
      .post('/api/quotes')
      .set('Authorization', authHeader())
      .send({ ...validBody, items: [] });

    expect(res.status).toBe(400);
  });

  it('отклоняет тело без имени заказчика', async () => {
    const res = await request(createApp())
      .post('/api/quotes')
      .set('Authorization', authHeader())
      .send({ ...validBody, client: { ...validBody.client, name: '' } });

    expect(res.status).toBe(400);
  });
});

describe('GET /api/quotes', () => {
  beforeEach(() => {
    findUniqueManager.mockClear();
    findManyQuote.mockClear();
  });

  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/quotes');
    expect(res.status).toBe(401);
  });

  it('менеджеру с заведением возвращает КП, отфильтрованные по venueId', async () => {
    const res = await request(createApp()).get('/api/quotes').set('Authorization', authHeader());

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: 2,
        clientName: 'Иван Иванов',
        clientPhone: '+375291234567',
        total: 1800,
        createdAt: '2026-08-02T00:00:00.000Z',
        managerName: 'Пётр',
        managerEmail: 'p@example.by',
        status: 'VIEWED',
      },
    ]);
    expect(findManyQuote).toHaveBeenCalledWith(
      expect.objectContaining({ where: { manager: { venueId: 10 } }, orderBy: { createdAt: 'desc' } }),
    );
  });

  it('ADMIN без venueId получает все КП без фильтра', async () => {
    findUniqueManager.mockResolvedValueOnce({ id: 7, venueId: null, venue: null });

    const res = await request(createApp()).get('/api/quotes').set('Authorization', authHeader());

    expect(res.status).toBe(200);
    expect(findManyQuote).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
  });
});

describe('GET /api/quotes/:id', () => {
  beforeEach(() => {
    findUniqueManager.mockClear();
    findUniqueQuote.mockClear();
    findUniqueQuote.mockResolvedValue(quoteDetailRecord);
  });

  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/quotes/2');
    expect(res.status).toBe(401);
  });

  it('своего заведения — полный снепшот с items/works/venue/manager', async () => {
    const res = await request(createApp()).get('/api/quotes/2').set('Authorization', authHeader());

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: 2,
      createdAt: '2026-08-02T00:00:00.000Z',
      client: { name: 'Иван Иванов', phone: '+375291234567', address: null, notes: null },
      items: [{ productId: 1, name: 'Gree Amber Prestige GWH09YE', price: 1350, qty: 1, imageUrl: null, attributes: {} }],
      works: [{ code: 'install_base', title: 'Монтаж оборудования', price: 450, qty: 1, isBase: true }],
      discount: 10,
      prepayment: 50,
      guarantee: 36,
      delivery: 3,
      dayWorks: 7,
      total: 1800,
      venueName: 'ZenAir',
      venueLogoUrl: null,
      venuePhone: '+375 (29) 855-55-96',
      venueAddress: null,
      managerName: 'Пётр',
      managerEmail: 'p@example.by',
      publicToken: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
      status: 'SENT',
      viewedAt: null,
      decidedAt: null,
      declineReason: null,
    });
  });

  it('несуществующее — 404', async () => {
    findUniqueQuote.mockResolvedValueOnce(null);

    const res = await request(createApp()).get('/api/quotes/999').set('Authorization', authHeader());
    expect(res.status).toBe(404);
  });

  it('чужого заведения — 404, не раскрываем существование', async () => {
    findUniqueQuote.mockResolvedValueOnce({ ...quoteDetailRecord, manager: { ...quoteDetailRecord.manager, venueId: 20 } });

    const res = await request(createApp()).get('/api/quotes/2').set('Authorization', authHeader());
    expect(res.status).toBe(404);
  });

  it('ADMIN без venueId видит чужое КП', async () => {
    findUniqueManager.mockResolvedValueOnce({ id: 7, venueId: null, venue: null });
    findUniqueQuote.mockResolvedValueOnce({ ...quoteDetailRecord, manager: { ...quoteDetailRecord.manager, venueId: 20 } });

    const res = await request(createApp()).get('/api/quotes/2').set('Authorization', authHeader());
    expect(res.status).toBe(200);
  });
});

describe('PATCH /api/quotes/:id/decision', () => {
  beforeEach(() => {
    findUniqueManager.mockClear();
    findUniqueQuote.mockClear();
    findUniqueQuote.mockResolvedValue(quoteDetailRecord);
    setDecision.mockClear();
  });

  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).patch('/api/quotes/2/decision').send({ status: 'ACCEPTED' });
    expect(res.status).toBe(401);
  });

  it('отмечает согласие клиента', async () => {
    const res = await request(createApp())
      .patch('/api/quotes/2/decision')
      .set('Authorization', authHeader())
      .send({ status: 'ACCEPTED' });

    expect(res.status).toBe(200);
    expect(setDecision).toHaveBeenCalledWith(2, 'ACCEPTED', null);
  });

  it('отказ сохраняется вместе с причиной', async () => {
    const res = await request(createApp())
      .patch('/api/quotes/2/decision')
      .set('Authorization', authHeader())
      .send({ status: 'DECLINED', declineReason: 'Дорого, взял у конкурента' });

    expect(res.status).toBe(200);
    expect(setDecision).toHaveBeenCalledWith(2, 'DECLINED', 'Дорого, взял у конкурента');
  });

  it('отказ без причины не принимается — иначе воронка ничего не объясняет', async () => {
    const res = await request(createApp())
      .patch('/api/quotes/2/decision')
      .set('Authorization', authHeader())
      .send({ status: 'DECLINED' });

    expect(res.status).toBe(400);
    expect(setDecision).not.toHaveBeenCalled();
  });

  it('КП чужого заведения — 404, не раскрываем существование', async () => {
    findUniqueQuote.mockResolvedValueOnce({ ...quoteDetailRecord, manager: { ...quoteDetailRecord.manager, venueId: 99 } });

    const res = await request(createApp())
      .patch('/api/quotes/2/decision')
      .set('Authorization', authHeader())
      .send({ status: 'ACCEPTED' });

    expect(res.status).toBe(404);
    expect(setDecision).not.toHaveBeenCalled();
  });
});
