import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const managers: Record<number, { id: number; email: string; role: string; active: boolean }> = {
  1: { id: 1, email: 'manager@example.by', role: 'MANAGER', active: true },
  2: { id: 2, email: 'admin@example.by', role: 'ADMIN', active: true },
};

const works: Record<number, { id: number; code: string; title: string; defaultPrice: number; isBase: boolean; sortOrder: number }> = {
  1: { id: 1, code: 'install_base', title: 'Монтаж оборудования', defaultPrice: 450, isBase: true, sortOrder: 0 },
  2: { id: 2, code: 'wall_chase', title: 'Штробление стен', defaultPrice: 80, isBase: false, sortOrder: 1 },
};

const findUniqueManager = vi.fn(async ({ where: { id } }: { where: { id: number } }) => managers[id] ?? null);
const findUniqueWork = vi.fn(async ({ where: { id } }: { where: { id: number } }) => works[id] ?? null);
const createWork = vi.fn(
  async ({ data }: { data: { code: string; title: string; defaultPrice: number; sortOrder: number; isBase: boolean } }) => ({
    id: 20,
    ...data,
  }),
);
const updateWork = vi.fn(async ({ where: { id }, data }: { where: { id: number }; data: Record<string, unknown> }) => ({
  ...works[id],
  ...data,
}));
const deleteWork = vi.fn(async () => ({}));
const createAuditLog = vi.fn(async () => ({}));

vi.mock('../prisma', () => ({
  prisma: {
    manager: { findUnique: findUniqueManager },
    installationWork: { findUnique: findUniqueWork, create: createWork, update: updateWork, delete: deleteWork },
    auditLog: { create: createAuditLog },
  },
}));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader(id: number) {
  return `Bearer ${signAccessToken(id)}`;
}

beforeEach(() => {
  findUniqueManager.mockClear();
  findUniqueWork.mockClear();
  createWork.mockClear();
  updateWork.mockClear();
  deleteWork.mockClear();
  createAuditLog.mockClear();
});

describe('POST /api/admin/installation-works', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).post('/api/admin/installation-works');
    expect(res.status).toBe(401);
  });

  it('обычному менеджеру отвечает 403', async () => {
    const res = await request(createApp())
      .post('/api/admin/installation-works')
      .set('Authorization', authHeader(1))
      .send({ code: 'x', title: 'X', defaultPrice: 10, sortOrder: 2 });
    expect(res.status).toBe(403);
    expect(createWork).not.toHaveBeenCalled();
  });

  it('ADMIN создаёт работу, isBase всегда false', async () => {
    const res = await request(createApp())
      .post('/api/admin/installation-works')
      .set('Authorization', authHeader(2))
      .send({ code: 'pipe_extra', title: 'Доп. метр трассы', defaultPrice: 25, sortOrder: 2, isBase: true });

    expect(res.status).toBe(201);
    expect(createWork).toHaveBeenCalledWith({
      data: { code: 'pipe_extra', title: 'Доп. метр трассы', defaultPrice: 25, sortOrder: 2, isBase: false },
    });
    expect(res.body.isBase).toBe(false);
  });

  it('пустой код — 400', async () => {
    const res = await request(createApp())
      .post('/api/admin/installation-works')
      .set('Authorization', authHeader(2))
      .send({ code: '', title: 'X', defaultPrice: 10, sortOrder: 2 });
    expect(res.status).toBe(400);
    expect(createWork).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/admin/installation-works/:id', () => {
  it('обновляет частично (title/defaultPrice/sortOrder), code не меняется', async () => {
    const res = await request(createApp())
      .patch('/api/admin/installation-works/2')
      .set('Authorization', authHeader(2))
      .send({ defaultPrice: 95 });

    expect(res.status).toBe(200);
    expect(updateWork).toHaveBeenCalledWith({ where: { id: 2 }, data: { defaultPrice: 95 } });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(createAuditLog).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: 2,
        action: 'installation_work.update',
        targetType: 'InstallationWork',
        targetId: 2,
        venueId: null,
        changes: { defaultPrice: { from: 80, to: 95 } },
      }),
    });
  });

  it('несуществующая работа — 404', async () => {
    const res = await request(createApp())
      .patch('/api/admin/installation-works/999')
      .set('Authorization', authHeader(2))
      .send({ defaultPrice: 95 });
    expect(res.status).toBe(404);
    expect(updateWork).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/admin/installation-works/:id', () => {
  it('обычную работу удаляет', async () => {
    const res = await request(createApp()).delete('/api/admin/installation-works/2').set('Authorization', authHeader(2));
    expect(res.status).toBe(204);
    expect(deleteWork).toHaveBeenCalledWith({ where: { id: 2 } });
  });

  it('базовую работу (isBase) удалить нельзя — 400', async () => {
    const res = await request(createApp()).delete('/api/admin/installation-works/1').set('Authorization', authHeader(2));
    expect(res.status).toBe(400);
    expect(deleteWork).not.toHaveBeenCalled();
  });

  it('несуществующую — 404', async () => {
    const res = await request(createApp()).delete('/api/admin/installation-works/999').set('Authorization', authHeader(2));
    expect(res.status).toBe(404);
  });
});
