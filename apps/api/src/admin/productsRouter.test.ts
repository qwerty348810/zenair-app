import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const managers: Record<number, { id: number; email: string; role: string; active: boolean }> = {
  1: { id: 1, email: 'manager@example.by', role: 'MANAGER', active: true },
  2: { id: 2, email: 'admin@example.by', role: 'ADMIN', active: true },
  3: { id: 3, email: 'admin', role: 'SUPER_ADMIN', active: true },
};

const products: Record<number, Record<string, unknown>> = {
  10: {
    id: 10,
    wcId: 100,
    sku: 'AS35',
    name: 'Haier Flexis',
    brand: 'Haier',
    series: 'Flexis',
    price: 3740,
    imageUrl: null,
    attributes: {},
    active: true,
    venueId: 5,
  },
};

const findUniqueManager = vi.fn(async ({ where: { id } }: { where: { id: number } }) => managers[id] ?? null);
const findUniqueProduct = vi.fn(async ({ where: { id } }: { where: { id: number } }) => products[id] ?? null);
const rawUpdateProductPrice = vi.fn(async (id: number, price: number) => {
  products[id] = { ...products[id], price };
});
const findUniqueOrThrowProduct = vi.fn(async ({ where: { id } }: { where: { id: number } }) => products[id]);
const createAuditLog = vi.fn(async () => ({}));

vi.mock('../prisma', () => ({
  prisma: {
    manager: { findUnique: findUniqueManager },
    product: { findUnique: findUniqueProduct, findUniqueOrThrow: findUniqueOrThrowProduct },
    auditLog: { create: createAuditLog },
  },
}));

vi.mock('../rawDb', () => ({ rawUpdateProductPrice }));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader(id: number) {
  return `Bearer ${signAccessToken(id)}`;
}

beforeEach(() => {
  products[10] = { ...products[10], price: 3740 };
  findUniqueManager.mockClear();
  findUniqueProduct.mockClear();
  rawUpdateProductPrice.mockClear();
  createAuditLog.mockClear();
});

describe('PATCH /api/admin/products/:id', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).patch('/api/admin/products/10').send({ price: 100 });
    expect(res.status).toBe(401);
  });

  it('обычному менеджеру отвечает 403', async () => {
    const res = await request(createApp())
      .patch('/api/admin/products/10')
      .set('Authorization', authHeader(1))
      .send({ price: 100 });
    expect(res.status).toBe(403);
    expect(rawUpdateProductPrice).not.toHaveBeenCalled();
  });

  it.each([
    ['ADMIN', 2],
    ['SUPER_ADMIN', 3],
  ])('%s меняет цену и пишет запись в аудит-лог', async (_role, managerId) => {
    const res = await request(createApp())
      .patch('/api/admin/products/10')
      .set('Authorization', authHeader(managerId))
      .send({ price: 3500 });

    expect(res.status).toBe(200);
    expect(rawUpdateProductPrice).toHaveBeenCalledWith(10, 3500);
    expect(res.body).toMatchObject({ id: 10, price: 3500, name: 'Haier Flexis' });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(createAuditLog).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: managerId,
        action: 'product.update',
        targetType: 'Product',
        targetId: 10,
        venueId: 5,
        changes: { price: { from: 3740, to: 3500 } },
      }),
    });
  });

  it('отрицательная цена — 400', async () => {
    const res = await request(createApp())
      .patch('/api/admin/products/10')
      .set('Authorization', authHeader(2))
      .send({ price: -1 });
    expect(res.status).toBe(400);
    expect(rawUpdateProductPrice).not.toHaveBeenCalled();
  });

  it('цена не числом — 400', async () => {
    const res = await request(createApp())
      .patch('/api/admin/products/10')
      .set('Authorization', authHeader(2))
      .send({ price: 'abc' });
    expect(res.status).toBe(400);
    expect(rawUpdateProductPrice).not.toHaveBeenCalled();
  });

  it('несуществующий товар — 404', async () => {
    const res = await request(createApp())
      .patch('/api/admin/products/999')
      .set('Authorization', authHeader(2))
      .send({ price: 100 });
    expect(res.status).toBe(404);
    expect(rawUpdateProductPrice).not.toHaveBeenCalled();
  });
});
