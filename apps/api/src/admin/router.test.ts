import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { ADMIN_LOGIN } from '@zenair/shared';

const managers: Record<number, { id: number; email: string; role: string; active: boolean }> = {
  1: { id: 1, email: 'manager@example.by', role: 'MANAGER', active: true },
  2: { id: 2, email: ADMIN_LOGIN, role: 'SUPER_ADMIN', active: true },
  3: { id: 3, email: 'admin2@example.by', role: 'ADMIN', active: true },
};

const findUnique = vi.fn(async ({ where: { id } }: { where: { id: number } }) => managers[id] ?? null);
const syncProductsFromWooCommerce = vi.fn(async () => ({
  total: 2,
  upserted: 2,
  deactivated: 0,
  skipped: [],
}));

const findUniqueQuote = vi.fn();
const deleteQuote = vi.fn();
const deleteCustomer = vi.fn();

vi.mock('../prisma', () => ({
  prisma: {
    manager: { findUnique },
    quote: { findUnique: findUniqueQuote, delete: deleteQuote },
    customer: { delete: deleteCustomer },
  },
}));
vi.mock('../products/sync', () => ({ syncProductsFromWooCommerce }));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

beforeEach(() => {
  syncProductsFromWooCommerce.mockClear();
  findUniqueQuote.mockClear();
  deleteQuote.mockClear();
  deleteCustomer.mockClear();
});

describe('POST /api/admin/sync-products', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).post('/api/admin/sync-products');
    expect(res.status).toBe(401);
  });

  it('обычному менеджеру отвечает 403', async () => {
    const res = await request(createApp())
      .post('/api/admin/sync-products')
      .set('Authorization', `Bearer ${signAccessToken(1)}`);
    expect(res.status).toBe(403);
    expect(syncProductsFromWooCommerce).not.toHaveBeenCalled();
  });

  it('супер-админу запускает синк и возвращает результат', async () => {
    const res = await request(createApp())
      .post('/api/admin/sync-products')
      .set('Authorization', `Bearer ${signAccessToken(2)}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ total: 2, upserted: 2, deactivated: 0, skipped: [] });
    expect(syncProductsFromWooCommerce).toHaveBeenCalledTimes(1);
  });

  it('ADMIN (не только SUPER_ADMIN) тоже может запустить синк', async () => {
    const res = await request(createApp())
      .post('/api/admin/sync-products')
      .set('Authorization', `Bearer ${signAccessToken(3)}`);
    expect(res.status).toBe(200);
    expect(syncProductsFromWooCommerce).toHaveBeenCalledTimes(1);
  });
});

describe('DELETE /api/admin/quotes/:id', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).delete('/api/admin/quotes/1');
    expect(res.status).toBe(401);
  });

  it('обычному менеджеру отвечает 403 и ничего не удаляет', async () => {
    const res = await request(createApp())
      .delete('/api/admin/quotes/1')
      .set('Authorization', `Bearer ${signAccessToken(1)}`);

    expect(res.status).toBe(403);
    expect(deleteQuote).not.toHaveBeenCalled();
    expect(deleteCustomer).not.toHaveBeenCalled();
  });

  it('на несуществующий id отвечает 404', async () => {
    findUniqueQuote.mockResolvedValueOnce(null);

    const res = await request(createApp())
      .delete('/api/admin/quotes/999')
      .set('Authorization', `Bearer ${signAccessToken(2)}`);

    expect(res.status).toBe(404);
    expect(deleteQuote).not.toHaveBeenCalled();
  });

  it('супер-админу удаляет Quote и его Customer', async () => {
    findUniqueQuote.mockResolvedValueOnce({ id: 1, clientId: 42 });
    deleteQuote.mockResolvedValueOnce({});
    deleteCustomer.mockResolvedValueOnce({});

    const res = await request(createApp())
      .delete('/api/admin/quotes/1')
      .set('Authorization', `Bearer ${signAccessToken(2)}`);

    expect(res.status).toBe(204);
    expect(deleteQuote).toHaveBeenCalledWith({ where: { id: 1 } });
    expect(deleteCustomer).toHaveBeenCalledWith({ where: { id: 42 } });
  });
});
