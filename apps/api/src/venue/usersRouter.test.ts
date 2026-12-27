import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

interface FakeManager {
  id: number;
  email: string;
  name: string | null;
  role: string;
  active: boolean;
  venueId: number | null;
  deletedAt: Date | null;
}

const managers: Record<number, FakeManager> = {
  1: { id: 1, email: 'manager@example.by', name: null, role: 'MANAGER', active: true, venueId: 10, deletedAt: null },
  2: { id: 2, email: 'other-manager@example.by', name: null, role: 'MANAGER', active: true, venueId: 20, deletedAt: null },
  3: { id: 3, email: 'client@example.by', name: null, role: 'CLIENT', active: true, venueId: 10, deletedAt: null },
  4: { id: 4, email: 'other-client@example.by', name: null, role: 'CLIENT', active: true, venueId: 20, deletedAt: null },
  5: { id: 5, email: 'homeless@example.by', name: null, role: 'MANAGER', active: true, venueId: null, deletedAt: null },
  6: { id: 6, email: 'admin@example.by', name: null, role: 'ADMIN', active: true, venueId: null, deletedAt: null },
};

const findUniqueManager = vi.fn(async ({ where: { id } }: { where: { id: number } }) => managers[id] ?? null);
const findManyManager = vi.fn(async ({ where }: { where: { venueId: number; role: string } }) =>
  Object.values(managers).filter((m) => m.venueId === where.venueId && m.role === where.role),
);
const createManager = vi.fn(
  async ({ data }: { data: { email: string; name?: string | null; role: string; venueId: number } }) => ({
    id: 100,
    email: data.email,
    name: data.name ?? null,
    role: data.role,
    venueId: data.venueId,
    active: true,
    deletedAt: null,
  }),
);
const updateManager = vi.fn(async ({ where: { id }, data }: { where: { id: number }; data: Record<string, unknown> }) => ({
  ...managers[id],
  ...data,
}));
const findUniqueOrThrowManager = vi.fn(async ({ where: { id } }: { where: { id: number } }) => {
  const manager = managers[id];
  if (!manager) throw new Error('not found');
  return manager;
});
const rawUpdateManagerStatus = vi.fn(async (id: number, data: { active: boolean; deletedAt: Date | null }) => {
  const manager = managers[id];
  if (manager) Object.assign(manager, data);
});

vi.mock('../prisma', () => ({
  prisma: {
    manager: {
      findUnique: findUniqueManager,
      findMany: findManyManager,
      create: createManager,
      update: updateManager,
      findUniqueOrThrow: findUniqueOrThrowManager,
    },
  },
}));

vi.mock('../rawDb', () => ({ rawUpdateManagerStatus }));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader(id: number) {
  return `Bearer ${signAccessToken(id)}`;
}

beforeEach(() => {
  findUniqueManager.mockClear();
  findManyManager.mockClear();
  createManager.mockClear();
  updateManager.mockClear();
  findUniqueOrThrowManager.mockClear();
  rawUpdateManagerStatus.mockClear();
});

describe('GET /api/venue/users', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/venue/users');
    expect(res.status).toBe(401);
  });

  it('MANAGER видит только CLIENT своего заведения', async () => {
    const res = await request(createApp()).get('/api/venue/users').set('Authorization', authHeader(1));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { id: 3, email: 'client@example.by', name: null, role: 'CLIENT', venueId: 10, active: true, status: 'ACTIVE' },
    ]);
    expect(findManyManager).toHaveBeenCalledWith({ where: { venueId: 10, role: 'CLIENT' }, orderBy: { email: 'asc' } });
  });

  it('менеджер без заведения — 404', async () => {
    const res = await request(createApp()).get('/api/venue/users').set('Authorization', authHeader(5));
    expect(res.status).toBe(404);
  });
});

describe('POST /api/venue/users', () => {
  it('создаёт CLIENT в своём заведении, роль/venueId из тела запроса игнорируются', async () => {
    const res = await request(createApp())
      .post('/api/venue/users')
      .set('Authorization', authHeader(1))
      .send({ email: 'new@example.by', password: 'password123', role: 'ADMIN', venueId: 999 });

    expect(res.status).toBe(201);
    expect(createManager).toHaveBeenCalledWith({
      data: expect.objectContaining({ email: 'new@example.by', role: 'CLIENT', venueId: 10 }),
    });
    expect(res.body).toEqual(expect.objectContaining({ role: 'CLIENT', venueId: 10 }));
  });

  it('короткий пароль — 400', async () => {
    const res = await request(createApp())
      .post('/api/venue/users')
      .set('Authorization', authHeader(1))
      .send({ email: 'new@example.by', password: '123' });
    expect(res.status).toBe(400);
    expect(createManager).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/venue/users/:id/active', () => {
  it('деактивирует CLIENT своего заведения', async () => {
    const res = await request(createApp())
      .patch('/api/venue/users/3/active')
      .set('Authorization', authHeader(1))
      .send({ active: false });

    expect(res.status).toBe(200);
    expect(updateManager).toHaveBeenCalledWith({ where: { id: 3 }, data: { active: false } });
  });

  it('чужого CLIENT (другое заведение) — 404, update не вызывается', async () => {
    const res = await request(createApp())
      .patch('/api/venue/users/4/active')
      .set('Authorization', authHeader(1))
      .send({ active: false });

    expect(res.status).toBe(404);
    expect(updateManager).not.toHaveBeenCalled();
  });

  it('MANAGER своего же заведения (не CLIENT) — 404, нельзя деактивировать через этот роут', async () => {
    const res = await request(createApp())
      .patch('/api/venue/users/1/active')
      .set('Authorization', authHeader(1))
      .send({ active: false });

    expect(res.status).toBe(404);
    expect(updateManager).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/venue/users/:id/status', () => {
  it('удаляет (мягко) CLIENT своего заведения', async () => {
    const res = await request(createApp())
      .patch('/api/venue/users/3/status')
      .set('Authorization', authHeader(1))
      .send({ status: 'DELETED' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DELETED');
    expect(rawUpdateManagerStatus).toHaveBeenCalledWith(3, { active: false, deletedAt: expect.any(Date) });
  });

  it('чужого CLIENT (другое заведение) — 404, update не вызывается', async () => {
    const res = await request(createApp())
      .patch('/api/venue/users/4/status')
      .set('Authorization', authHeader(1))
      .send({ status: 'DELETED' });

    expect(res.status).toBe(404);
    expect(rawUpdateManagerStatus).not.toHaveBeenCalled();
  });
});
