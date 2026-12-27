import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const managers: Record<number, { id: number; email: string; role: string; active: boolean; venueId: number | null }> = {
  1: { id: 1, email: 'manager@example.by', role: 'MANAGER', active: true, venueId: 10 },
  2: { id: 2, email: 'admin@example.by', role: 'ADMIN', active: true, venueId: null },
  3: { id: 3, email: 'client@example.by', role: 'CLIENT', active: true, venueId: 10 },
  4: { id: 4, email: 'homeless@example.by', role: 'MANAGER', active: true, venueId: null },
};

const venues: Record<number, { id: number; name: string; logoUrl: string | null; bannerUrl: string | null; phone: string; address: string | null }> = {
  10: { id: 10, name: 'ZenAir', logoUrl: null, bannerUrl: null, phone: '+375 (29) 855-55-96', address: null },
};

const findUniqueManager = vi.fn(async ({ where: { id } }: { where: { id: number } }) => managers[id] ?? null);
const findUniqueVenue = vi.fn(async ({ where: { id } }: { where: { id: number } }) => (venues[id] ? { ...venues[id] } : null));
const findUniqueOrThrowVenue = vi.fn(async ({ where: { id } }: { where: { id: number } }) => {
  const venue = venues[id];
  if (!venue) throw new Error('not found');
  return venue;
});
const rawUpdateVenue = vi.fn(async (id: number, data: Record<string, unknown>) => {
  Object.assign(venues[id], data);
});

const createAuditLog = vi.fn(async () => ({}));

vi.mock('../prisma', () => ({
  prisma: {
    manager: { findUnique: findUniqueManager },
    venue: { findUnique: findUniqueVenue, findUniqueOrThrow: findUniqueOrThrowVenue },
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
  findUniqueVenue.mockClear();
  findUniqueOrThrowVenue.mockClear();
  rawUpdateVenue.mockClear();
  createAuditLog.mockClear();
});

describe('GET /api/venue', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/venue');
    expect(res.status).toBe(401);
  });

  it('CLIENT (ниже MANAGER) отвечает 403', async () => {
    const res = await request(createApp()).get('/api/venue').set('Authorization', authHeader(3));
    expect(res.status).toBe(403);
  });

  it('MANAGER получает своё заведение', async () => {
    const res = await request(createApp()).get('/api/venue').set('Authorization', authHeader(1));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 10, name: 'ZenAir', logoUrl: null, bannerUrl: null, phone: '+375 (29) 855-55-96', address: null });
  });

  it('менеджер без заведения — 404', async () => {
    const res = await request(createApp()).get('/api/venue').set('Authorization', authHeader(4));
    expect(res.status).toBe(404);
    expect(findUniqueVenue).not.toHaveBeenCalled();
  });

  it('ADMIN без заведения — тоже 404 (сюда ходят через /admin/venues)', async () => {
    const res = await request(createApp()).get('/api/venue').set('Authorization', authHeader(2));
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/venue', () => {
  it('MANAGER обновляет только своё заведение, частично', async () => {
    const res = await request(createApp())
      .patch('/api/venue')
      .set('Authorization', authHeader(1))
      .send({ phone: '+375299998877' });

    expect(res.status).toBe(200);
    expect(rawUpdateVenue).toHaveBeenCalledWith(10, { phone: '+375299998877' });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(createAuditLog).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: 1,
        action: 'venue.update',
        targetType: 'Venue',
        targetId: 10,
        venueId: 10,
        changes: { phone: { from: '+375 (29) 855-55-96', to: '+375299998877' } },
      }),
    });
  });

  it('пустое имя — 400', async () => {
    const res = await request(createApp()).patch('/api/venue').set('Authorization', authHeader(1)).send({ name: '' });
    expect(res.status).toBe(400);
    expect(rawUpdateVenue).not.toHaveBeenCalled();
  });

  it('менеджер без заведения — 404, update не вызывается', async () => {
    const res = await request(createApp()).patch('/api/venue').set('Authorization', authHeader(4)).send({ phone: '+375291112233' });
    expect(res.status).toBe(404);
    expect(rawUpdateVenue).not.toHaveBeenCalled();
  });
});
