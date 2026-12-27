import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const managers: Record<number, { id: number; email: string; role: string; active: boolean }> = {
  1: { id: 1, email: 'manager@example.by', role: 'MANAGER', active: true },
  2: { id: 2, email: 'admin@example.by', role: 'ADMIN', active: true },
};

const venues: Record<number, { id: number; name: string; logoUrl: string | null; bannerUrl: string | null; phone: string; address: string | null }> = {
  10: { id: 10, name: 'ZenAir', logoUrl: null, bannerUrl: null, phone: '+375 (29) 855-55-96', address: null },
};

const findUniqueManager = vi.fn(async ({ where: { id } }: { where: { id: number } }) => managers[id] ?? null);
const findManyVenue = vi.fn(async () => Object.values(venues));
const findUniqueVenue = vi.fn(async ({ where: { id } }: { where: { id: number } }) => (venues[id] ? { ...venues[id] } : null));
const findUniqueOrThrowVenue = vi.fn(async ({ where: { id } }: { where: { id: number } }) => {
  const venue = venues[id];
  if (!venue) throw new Error('not found');
  return venue;
});
const createVenue = vi.fn(
  async ({ data }: { data: { name: string; phone: string; address?: string; logoUrl?: string; bannerUrl?: string } }) => ({
    id: 20,
    name: data.name,
    phone: data.phone,
    address: data.address ?? null,
    logoUrl: data.logoUrl ?? null,
    bannerUrl: data.bannerUrl ?? null,
  }),
);
const rawUpdateVenue = vi.fn(async (id: number, data: Record<string, unknown>) => {
  Object.assign(venues[id], data);
});
const findManyProduct = vi.fn(async () => [
  { id: 1, sku: 'A1', name: 'Gree GWH09', brand: 'Gree', series: 'Amber', price: 1350, imageUrl: null, attributes: {}, active: true },
]);
const createManyProduct = vi.fn(async () => ({ count: 1 }));
const createAuditLog = vi.fn(async () => ({}));

vi.mock('../prisma', () => ({
  prisma: {
    manager: { findUnique: findUniqueManager },
    venue: { findMany: findManyVenue, findUnique: findUniqueVenue, findUniqueOrThrow: findUniqueOrThrowVenue, create: createVenue },
    product: { findMany: findManyProduct, createMany: createManyProduct },
    auditLog: { create: createAuditLog },
  },
}));

vi.mock('../rawDb', () => ({ rawUpdateVenue }));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader(id: number) {
  return `Bearer ${signAccessToken(id)}`;
}

beforeEach(() => {
  findUniqueManager.mockClear();
  findManyVenue.mockClear();
  findUniqueVenue.mockClear();
  findUniqueOrThrowVenue.mockClear();
  createVenue.mockClear();
  rawUpdateVenue.mockClear();
  findManyProduct.mockClear();
  createManyProduct.mockClear();
  createAuditLog.mockClear();
});

describe('GET /api/admin/venues', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/admin/venues');
    expect(res.status).toBe(401);
  });

  it('обычному менеджеру отвечает 403', async () => {
    const res = await request(createApp()).get('/api/admin/venues').set('Authorization', authHeader(1));
    expect(res.status).toBe(403);
  });

  it('ADMIN получает список заведений', async () => {
    const res = await request(createApp()).get('/api/admin/venues').set('Authorization', authHeader(2));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: 10, name: 'ZenAir', logoUrl: null, bannerUrl: null, phone: '+375 (29) 855-55-96', address: null }]);
  });
});

describe('POST /api/admin/venues', () => {
  it('создаёт заведение с пустым меню без templateVenueId', async () => {
    const res = await request(createApp())
      .post('/api/admin/venues')
      .set('Authorization', authHeader(2))
      .send({ name: 'Новое', phone: '+375291112233' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 20, name: 'Новое', phone: '+375291112233', address: null, logoUrl: null, bannerUrl: null });
    expect(createManyProduct).not.toHaveBeenCalled();
  });

  it('с templateVenueId копирует каталог шаблона (wcId: null)', async () => {
    const res = await request(createApp())
      .post('/api/admin/venues')
      .set('Authorization', authHeader(2))
      .send({ name: 'Новое', phone: '+375291112233', templateVenueId: 10 });

    expect(res.status).toBe(201);
    expect(findManyProduct).toHaveBeenCalledWith({ where: { venueId: 10 } });
    expect(createManyProduct).toHaveBeenCalledWith({
      data: [expect.objectContaining({ wcId: null, name: 'Gree GWH09', venueId: 20 })],
    });
  });

  it('несуществующий templateVenueId — 400', async () => {
    const res = await request(createApp())
      .post('/api/admin/venues')
      .set('Authorization', authHeader(2))
      .send({ name: 'Новое', phone: '+375291112233', templateVenueId: 999 });

    expect(res.status).toBe(400);
    expect(createVenue).not.toHaveBeenCalled();
  });

  it('без имени — 400', async () => {
    const res = await request(createApp())
      .post('/api/admin/venues')
      .set('Authorization', authHeader(2))
      .send({ name: '', phone: '+375291112233' });

    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/admin/venues/:id', () => {
  it('обновляет частично (только переданные поля)', async () => {
    const res = await request(createApp())
      .patch('/api/admin/venues/10')
      .set('Authorization', authHeader(2))
      .send({ phone: '+375299998877' });

    expect(res.status).toBe(200);
    expect(rawUpdateVenue).toHaveBeenCalledWith(10, { phone: '+375299998877' });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(createAuditLog).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: 2,
        action: 'venue.update',
        targetType: 'Venue',
        targetId: 10,
        venueId: 10,
        changes: { phone: { from: '+375 (29) 855-55-96', to: '+375299998877' } },
      }),
    });
  });

  it('обновляет bannerUrl', async () => {
    const res = await request(createApp())
      .patch('/api/admin/venues/10')
      .set('Authorization', authHeader(2))
      .send({ bannerUrl: '/uploads/banner.png' });

    expect(res.status).toBe(200);
    expect(res.body.bannerUrl).toBe('/uploads/banner.png');
    expect(rawUpdateVenue).toHaveBeenCalledWith(10, { bannerUrl: '/uploads/banner.png' });
  });

  it('несуществующее заведение — 404', async () => {
    const res = await request(createApp())
      .patch('/api/admin/venues/999')
      .set('Authorization', authHeader(2))
      .send({ phone: '+375299998877' });

    expect(res.status).toBe(404);
  });
});
