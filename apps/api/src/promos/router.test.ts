import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const percentBody = {
  client: { name: 'Иван Иванов', phone: '+375291234567' },
  productId: 1,
  product: { name: 'Gree Amber Prestige GWH09YE', imageUrl: null, price: 1350 },
  title: 'Летняя распродажа',
  discountType: 'PERCENT',
  discountPercent: 20,
  priceDiscounted: 1080,
};

const bundleBody = {
  client: { name: 'Иван Иванов', phone: '+375291234567' },
  productId: 1,
  product: { name: 'Gree Amber Prestige GWH09YE', imageUrl: null, price: 1350 },
  title: '2+1 в подарок',
  discountType: 'BUNDLE',
  bundlePayCount: 2,
  bundleFreeCount: 1,
  priceDiscounted: 2700,
};

const fixedBody = {
  client: { name: 'Иван Иванов', phone: '+375291234567' },
  productId: 1,
  product: { name: 'Gree Amber Prestige GWH09YE', imageUrl: null, price: 1350 },
  title: 'Спеццена',
  discountType: 'FIXED_PRICE',
  priceDiscounted: 999,
};

const createCustomer = vi.fn(async () => ({ id: 42 }));
const createPromo = vi.fn(async ({ data }: { data: { clientId: number } }) => ({
  id: 1,
  clientId: data.clientId,
  createdAt: new Date('2026-08-12T00:00:00.000Z'),
}));

vi.mock('../prisma', () => ({
  prisma: {
    customer: { create: createCustomer },
    promo: { create: createPromo },
  },
}));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader() {
  return `Bearer ${signAccessToken(7)}`;
}

describe('POST /api/promos', () => {
  beforeEach(() => {
    createCustomer.mockClear();
    createPromo.mockClear();
  });

  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).post('/api/promos').send(percentBody);
    expect(res.status).toBe(401);
  });

  it('создаёт акцию по шаблону % скидка', async () => {
    const res = await request(createApp()).post('/api/promos').set('Authorization', authHeader()).send(percentBody);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 1, clientId: 42, createdAt: '2026-08-12T00:00:00.000Z' });
    expect(createCustomer).toHaveBeenCalledWith({ data: percentBody.client });
    expect(createPromo).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          managerId: 7,
          clientId: 42,
          productId: 1,
          productSnapshot: percentBody.product,
          title: 'Летняя распродажа',
          discountType: 'PERCENT',
          discountPercent: 20,
          bundlePayCount: undefined,
          bundleFreeCount: undefined,
          priceOriginal: 1350,
          priceDiscounted: 1080,
        }),
      }),
    );
  });

  it('создаёт акцию по шаблону N+M в подарок', async () => {
    const res = await request(createApp()).post('/api/promos').set('Authorization', authHeader()).send(bundleBody);

    expect(res.status).toBe(201);
    expect(createPromo).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          discountType: 'BUNDLE',
          discountPercent: undefined,
          bundlePayCount: 2,
          bundleFreeCount: 1,
          priceOriginal: 1350,
          priceDiscounted: 2700,
        }),
      }),
    );
  });

  it('создаёт акцию по шаблону фиксированной цены', async () => {
    const res = await request(createApp()).post('/api/promos').set('Authorization', authHeader()).send(fixedBody);

    expect(res.status).toBe(201);
    expect(createPromo).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          discountType: 'FIXED_PRICE',
          discountPercent: undefined,
          bundlePayCount: undefined,
          bundleFreeCount: undefined,
          priceOriginal: 1350,
          priceDiscounted: 999,
        }),
      }),
    );
  });

  it('отклоняет тело без имени заказчика', async () => {
    const res = await request(createApp())
      .post('/api/promos')
      .set('Authorization', authHeader())
      .send({ ...percentBody, client: { ...percentBody.client, name: '' } });

    expect(res.status).toBe(400);
  });

  it('отклоняет скидку вне диапазона 1-100', async () => {
    const res = await request(createApp())
      .post('/api/promos')
      .set('Authorization', authHeader())
      .send({ ...percentBody, discountPercent: 0 });

    expect(res.status).toBe(400);
  });

  it('отклоняет скидку больше 100', async () => {
    const res = await request(createApp())
      .post('/api/promos')
      .set('Authorization', authHeader())
      .send({ ...percentBody, discountPercent: 150 });

    expect(res.status).toBe(400);
  });

  it('отклоняет BUNDLE без bundleFreeCount', async () => {
    const withoutFreeCount = {
      client: bundleBody.client,
      productId: bundleBody.productId,
      product: bundleBody.product,
      title: bundleBody.title,
      discountType: bundleBody.discountType,
      bundlePayCount: bundleBody.bundlePayCount,
      priceDiscounted: bundleBody.priceDiscounted,
    };
    const res = await request(createApp()).post('/api/promos').set('Authorization', authHeader()).send(withoutFreeCount);

    expect(res.status).toBe(400);
  });
});
