import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';

interface FakeManager {
  id: number;
  email: string;
  role: string;
  active: boolean;
  venueId: number | null;
  name?: string | null;
  deletedAt?: Date | null;
}

const callers: Record<number, FakeManager> = {
  1: { id: 1, email: 'manager@example.by', role: 'MANAGER', active: true, venueId: 10, deletedAt: null },
  2: { id: 2, email: 'admin@example.by', role: 'ADMIN', active: true, venueId: null, deletedAt: null },
  3: { id: 3, email: 'superadmin@example.by', role: 'SUPER_ADMIN', active: true, venueId: null, deletedAt: null },
};

let targets: Record<number, FakeManager> = {};
let nextId = 100;

const findUniqueManager = vi.fn(async ({ where: { id } }: { where: { id: number } }) => {
  const manager = callers[id] ?? targets[id];
  return manager ? { ...manager } : null;
});
const findManyManager = vi.fn(async () => Object.values(callers));
const findFirstManager = vi.fn(async () => null as FakeManager | null);
const createManager = vi.fn(
  async ({ data }: { data: { email: string; name?: string; role: string; venueId?: number } }) => {
    const manager: FakeManager = {
      id: nextId++,
      email: data.email,
      role: data.role,
      active: true,
      venueId: data.venueId ?? null,
      name: data.name ?? null,
      deletedAt: null,
    };
    targets[manager.id] = manager;
    return manager;
  },
);
const updateManager = vi.fn(async ({ where: { id }, data }: { where: { id: number }; data: Record<string, unknown> }) => ({
  ...(callers[id] ?? targets[id]),
  ...data,
}));
const findUniqueOrThrowManager = vi.fn(async ({ where: { id } }: { where: { id: number } }) => {
  const manager = callers[id] ?? targets[id];
  if (!manager) throw new Error('not found');
  return manager;
});
const rawUpdateManagerStatus = vi.fn(async (id: number, data: { active: boolean; deletedAt: Date | null }) => {
  const manager = callers[id] ?? targets[id];
  if (manager) Object.assign(manager, data);
});
const findUniqueVenue = vi.fn(async ({ where: { id } }: { where: { id: number } }) => (id === 10 ? { id: 10 } : null));
const createAuditLog = vi.fn(async () => ({}));

vi.mock('../prisma', () => ({
  prisma: {
    manager: {
      findUnique: findUniqueManager,
      findMany: findManyManager,
      findFirst: findFirstManager,
      create: createManager,
      update: updateManager,
      findUniqueOrThrow: findUniqueOrThrowManager,
    },
    venue: { findUnique: findUniqueVenue },
    auditLog: { create: createAuditLog },
  },
}));

vi.mock('../rawDb', () => ({ rawUpdateManagerStatus }));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader(id: number) {
  return `Bearer ${signAccessToken(id)}`;
}

beforeEach(() => {
  targets = { 50: { id: 50, email: 'target-manager@example.by', role: 'MANAGER', active: true, venueId: 10, deletedAt: null } };
  nextId = 100;
  findUniqueManager.mockClear();
  findManyManager.mockClear();
  findFirstManager.mockClear();
  findFirstManager.mockResolvedValue(null);
  createManager.mockClear();
  updateManager.mockClear();
  findUniqueOrThrowManager.mockClear();
  rawUpdateManagerStatus.mockClear();
  findUniqueVenue.mockClear();
  createAuditLog.mockClear();
});

describe('GET /api/admin/users', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/admin/users');
    expect(res.status).toBe(401);
  });

  it('обычному менеджеру отвечает 403', async () => {
    const res = await request(createApp()).get('/api/admin/users').set('Authorization', authHeader(1));
    expect(res.status).toBe(403);
  });

  it('ADMIN получает список пользователей', async () => {
    const res = await request(createApp()).get('/api/admin/users').set('Authorization', authHeader(2));
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);
  });
});

describe('POST /api/admin/users', () => {
  it('ADMIN создаёт MANAGER в свободном заведении', async () => {
    const res = await request(createApp())
      .post('/api/admin/users')
      .set('Authorization', authHeader(2))
      .send({ email: 'new@example.by', password: 'password123', role: 'MANAGER', venueId: 10 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ email: 'new@example.by', role: 'MANAGER', venueId: 10 });
  });

  it('без venueId для роли MANAGER — 400', async () => {
    const res = await request(createApp())
      .post('/api/admin/users')
      .set('Authorization', authHeader(2))
      .send({ email: 'new@example.by', password: 'password123', role: 'MANAGER' });

    expect(res.status).toBe(400);
  });

  it('ADMIN не может назначить роль ADMIN — 403', async () => {
    const res = await request(createApp())
      .post('/api/admin/users')
      .set('Authorization', authHeader(2))
      .send({ email: 'new-admin@example.by', password: 'password123', role: 'ADMIN' });

    expect(res.status).toBe(403);
    expect(createManager).not.toHaveBeenCalled();
  });

  it('SUPER_ADMIN может создать ADMIN', async () => {
    const res = await request(createApp())
      .post('/api/admin/users')
      .set('Authorization', authHeader(3))
      .send({ email: 'new-admin@example.by', password: 'password123', role: 'ADMIN' });

    expect(res.status).toBe(201);
  });

  it('в заведении уже есть MANAGER — 409', async () => {
    findFirstManager.mockResolvedValueOnce(targets[50]);

    const res = await request(createApp())
      .post('/api/admin/users')
      .set('Authorization', authHeader(2))
      .send({ email: 'second-manager@example.by', password: 'password123', role: 'MANAGER', venueId: 10 });

    expect(res.status).toBe(409);
    expect(createManager).not.toHaveBeenCalled();
  });

  it('несуществующее заведение — 400', async () => {
    const res = await request(createApp())
      .post('/api/admin/users')
      .set('Authorization', authHeader(2))
      .send({ email: 'x@example.by', password: 'password123', role: 'MANAGER', venueId: 999 });

    expect(res.status).toBe(400);
  });

  it('занятый email — 409', async () => {
    createManager.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' }),
    );

    const res = await request(createApp())
      .post('/api/admin/users')
      .set('Authorization', authHeader(2))
      .send({ email: 'manager@example.by', password: 'password123', role: 'MANAGER', venueId: 10 });

    expect(res.status).toBe(409);
  });
});

describe('PATCH /api/admin/users/:id/role', () => {
  it('нельзя менять свою роль — 403', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/2/role')
      .set('Authorization', authHeader(2))
      .send({ role: 'MANAGER' });

    expect(res.status).toBe(403);
    expect(updateManager).not.toHaveBeenCalled();
  });

  it('ADMIN не может менять роль другого ADMIN — 403', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/3/role')
      .set('Authorization', authHeader(2))
      .send({ role: 'MANAGER' });

    expect(res.status).toBe(403);
  });

  it('ADMIN меняет роль обычного пользователя', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/50/role')
      .set('Authorization', authHeader(2))
      .send({ role: 'CLIENT' });

    expect(res.status).toBe(200);
    expect(updateManager).toHaveBeenCalledWith({ where: { id: 50 }, data: { role: 'CLIENT' } });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(createAuditLog).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: 2,
        action: 'manager.role.update',
        targetType: 'Manager',
        targetId: 50,
        venueId: 10,
        changes: { role: { from: 'MANAGER', to: 'CLIENT' } },
      }),
    });
  });

  it('несуществующий пользователь — 404', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/999/role')
      .set('Authorization', authHeader(2))
      .send({ role: 'CLIENT' });

    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/admin/users/:id/active', () => {
  it('нельзя отключить самого себя — 403', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/2/active')
      .set('Authorization', authHeader(2))
      .send({ active: false });

    expect(res.status).toBe(403);
  });

  it('ADMIN не может отключить другого ADMIN — 403', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/3/active')
      .set('Authorization', authHeader(2))
      .send({ active: false });

    expect(res.status).toBe(403);
  });

  it('ADMIN отключает обычного пользователя', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/50/active')
      .set('Authorization', authHeader(2))
      .send({ active: false });

    expect(res.status).toBe(200);
    expect(updateManager).toHaveBeenCalledWith({ where: { id: 50 }, data: { active: false } });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(createAuditLog).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: 2,
        action: 'manager.active.update',
        targetType: 'Manager',
        targetId: 50,
        venueId: 10,
        changes: { active: { from: true, to: false } },
      }),
    });
  });
});

describe('PATCH /api/admin/users/:id/status', () => {
  it('нельзя изменить свой статус — 403', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/2/status')
      .set('Authorization', authHeader(2))
      .send({ status: 'DISABLED' });

    expect(res.status).toBe(403);
  });

  it('ADMIN не может управлять статусом другого ADMIN — 403', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/3/status')
      .set('Authorization', authHeader(2))
      .send({ status: 'DELETED' });

    expect(res.status).toBe(403);
  });

  it('ADMIN удаляет (мягко) обычного пользователя', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/50/status')
      .set('Authorization', authHeader(2))
      .send({ status: 'DELETED' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DELETED');
    expect(rawUpdateManagerStatus).toHaveBeenCalledWith(50, { active: false, deletedAt: expect.any(Date) });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(createAuditLog).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: 2,
        action: 'manager.status.update',
        targetType: 'Manager',
        targetId: 50,
        venueId: 10,
        changes: { status: { from: 'ACTIVE', to: 'DELETED' } },
      }),
    });
  });

  it('реактивация возвращает ACTIVE', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/50/status')
      .set('Authorization', authHeader(2))
      .send({ status: 'ACTIVE' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ACTIVE');
    expect(rawUpdateManagerStatus).toHaveBeenCalledWith(50, { active: true, deletedAt: null });
  });

  it('несуществующий пользователь — 404', async () => {
    const res = await request(createApp())
      .patch('/api/admin/users/999/status')
      .set('Authorization', authHeader(2))
      .send({ status: 'DISABLED' });

    expect(res.status).toBe(404);
  });
});
