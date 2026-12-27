import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const customerRecord = {
  id: 42,
  name: 'Иван Иванов',
  phone: '+375291234567',
  address: 'Минск',
  notes: 'Просил перезвонить после 18:00',
  quotes: [
    {
      id: 7,
      total: 1800,
      createdAt: new Date('2026-09-01T10:00:00.000Z'),
      status: 'ACCEPTED',
      manager: { name: 'Пётр' },
    },
    {
      id: 3,
      total: 1200,
      createdAt: new Date('2026-05-01T10:00:00.000Z'),
      status: 'DECLINED',
      manager: { name: 'Пётр' },
    },
  ],
};

const findUniqueManager = vi.fn(async () => ({ id: 7, venueId: 10 }));
const findUniqueCustomer = vi.fn(async () => customerRecord as typeof customerRecord | null);

vi.mock('../prisma', () => ({
  prisma: {
    manager: { findUnique: findUniqueManager },
    customer: { findUnique: findUniqueCustomer },
  },
}));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader() {
  return `Bearer ${signAccessToken(7)}`;
}

describe('GET /api/customers/:id', () => {
  beforeEach(() => {
    findUniqueManager.mockClear();
    findUniqueCustomer.mockClear();
    findUniqueCustomer.mockResolvedValue(customerRecord);
  });

  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/customers/42');
    expect(res.status).toBe(401);
  });

  it('отдаёт клиента со всей его историей КП', async () => {
    const res = await request(createApp()).get('/api/customers/42').set('Authorization', authHeader());

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: 42,
      name: 'Иван Иванов',
      phone: '+375291234567',
      notes: 'Просил перезвонить после 18:00',
    });
    expect(res.body.quotes).toHaveLength(2);
    expect(res.body.quotes[0]).toMatchObject({ id: 7, status: 'ACCEPTED', managerName: 'Пётр' });
  });

  it('история КП ограничена заведением сотрудника', async () => {
    await request(createApp()).get('/api/customers/42').set('Authorization', authHeader());

    expect(findUniqueCustomer).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          quotes: expect.objectContaining({ where: { manager: { venueId: 10 } } }),
        }),
      }),
    );
  });

  it('клиент без КП этого заведения — 404, чтобы перебором id не вычитать чужих', async () => {
    findUniqueCustomer.mockResolvedValueOnce({ ...customerRecord, quotes: [] });

    const res = await request(createApp()).get('/api/customers/42').set('Authorization', authHeader());

    expect(res.status).toBe(404);
  });

  it('несуществующий клиент — 404', async () => {
    findUniqueCustomer.mockResolvedValueOnce(null);

    const res = await request(createApp()).get('/api/customers/999').set('Authorization', authHeader());

    expect(res.status).toBe(404);
  });
});
