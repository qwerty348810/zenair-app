import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const TOKEN = 'a'.repeat(32);

const quoteRecord = {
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
  // Мок отдаёт запись целиком, игнорируя select роутера — специально, чтобы
  // тест поймал, если наружу вдруг начнут уходить внутренние поля.
  client: {
    name: 'Иван Иванов',
    phone: '+375291234567',
    address: 'Минск',
    notes: 'Просил перезвонить после 18:00',
  },
  manager: { name: 'Пётр', email: 'p@example.by' },
  status: 'SENT' as string,
  managerId: 7,
};

const findUniqueQuote = vi.fn(async () => quoteRecord as typeof quoteRecord | null);
const markViewed = vi.fn(async () => {});
const setDecision = vi.fn(async () => {});
const sendPush = vi.fn(async () => {});

vi.mock('../prisma', () => ({
  prisma: { quote: { findUnique: findUniqueQuote } },
}));

// Статусы КП пишутся сырым SQL в обход MySQL 1615 (см. rawDb.ts).
vi.mock('../rawDb', () => ({ rawMarkQuoteViewed: markViewed, rawSetQuoteDecision: setDecision }));

vi.mock('../push/send', () => ({ sendPushToManagers: sendPush }));

const { createApp } = await import('../app');

describe('GET /api/public/quotes/:token', () => {
  beforeEach(() => {
    findUniqueQuote.mockClear();
    markViewed.mockClear();
    setDecision.mockClear();
    sendPush.mockClear();
    quoteRecord.status = 'SENT';
  });

  it('отдаёт КП по токену без авторизации', async () => {
    const res = await request(createApp()).get(`/api/public/quotes/${TOKEN}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: 2,
      total: 1800,
      venueName: 'ZenAir',
      managerName: 'Пётр',
      client: { name: 'Иван Иванов', phone: '+375291234567', address: 'Минск' },
    });
    expect(findUniqueQuote).toHaveBeenCalledWith(expect.objectContaining({ where: { publicToken: TOKEN } }));
  });

  it('не отдаёт наружу внутреннюю заметку о клиенте и email менеджера', async () => {
    const res = await request(createApp()).get(`/api/public/quotes/${TOKEN}`);

    expect(res.body.client.notes).toBeUndefined();
    expect(res.body.managerEmail).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('перезвонить');
    expect(JSON.stringify(res.body)).not.toContain('p@example.by');
  });

  it('несуществующий токен — 404', async () => {
    findUniqueQuote.mockResolvedValueOnce(null);

    const res = await request(createApp()).get(`/api/public/quotes/${'b'.repeat(32)}`);

    expect(res.status).toBe(404);
  });

  it('токен неверного формата — 404 без похода в базу', async () => {
    const res = await request(createApp()).get('/api/public/quotes/не-токен');

    expect(res.status).toBe(404);
    expect(findUniqueQuote).not.toHaveBeenCalled();
  });

  it('первое открытие ссылки помечает КП просмотренным', async () => {
    await request(createApp()).get(`/api/public/quotes/${TOKEN}`);

    expect(markViewed).toHaveBeenCalledWith(2);
  });

  it('повторное открытие не переписывает дату просмотра и не откатывает статус', async () => {
    quoteRecord.status = 'ACCEPTED';

    await request(createApp()).get(`/api/public/quotes/${TOKEN}`);

    expect(markViewed).not.toHaveBeenCalled();
  });
});

describe('POST /api/public/quotes/:token/accept', () => {
  beforeEach(() => {
    findUniqueQuote.mockClear();
    markViewed.mockClear();
    setDecision.mockClear();
    sendPush.mockClear();
    quoteRecord.status = 'VIEWED';
  });

  it('принимает предложение и уведомляет автора КП', async () => {
    const res = await request(createApp()).post(`/api/public/quotes/${TOKEN}/accept`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ACCEPTED' });
    expect(setDecision).toHaveBeenCalledWith(2, 'ACCEPTED', null);
    expect(sendPush).toHaveBeenCalledWith([7], expect.objectContaining({ title: 'Клиент принял КП' }));
  });

  it('повторное нажатие не ошибка, но и не второе уведомление', async () => {
    quoteRecord.status = 'ACCEPTED';

    const res = await request(createApp()).post(`/api/public/quotes/${TOKEN}/accept`);

    expect(res.status).toBe(200);
    expect(setDecision).not.toHaveBeenCalled();
    expect(sendPush).not.toHaveBeenCalled();
  });

  it('по КП, которое менеджер уже отметил отказом, согласиться нельзя', async () => {
    quoteRecord.status = 'DECLINED';

    const res = await request(createApp()).post(`/api/public/quotes/${TOKEN}/accept`);

    expect(res.status).toBe(409);
    expect(setDecision).not.toHaveBeenCalled();
  });

  it('неизвестный токен — 404', async () => {
    findUniqueQuote.mockResolvedValueOnce(null);

    const res = await request(createApp()).post(`/api/public/quotes/${'c'.repeat(32)}/accept`);

    expect(res.status).toBe(404);
  });
});
