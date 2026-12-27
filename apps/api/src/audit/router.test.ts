import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

interface FakeManager {
  id: number;
  email: string;
  role: string;
  active: boolean;
  venueId: number | null;
}

const managers: Record<number, FakeManager> = {
  1: { id: 1, email: 'manager@example.by', role: 'MANAGER', active: true, venueId: 10 },
  6: { id: 6, email: 'admin@example.by', role: 'ADMIN', active: true, venueId: null },
  7: { id: 7, email: 'client@example.by', role: 'CLIENT', active: true, venueId: 10 },
  9: { id: 9, email: 'superadmin@example.by', role: 'SUPER_ADMIN', active: true, venueId: null },
  10: { id: 10, email: 'homeless-manager@example.by', role: 'MANAGER', active: true, venueId: null },
};

interface FakeLog {
  id: number;
  action: string;
  targetType: string;
  targetId: number;
  venueId: number | null;
  changes: unknown;
  createdAt: Date;
  actor: { name: string | null; email: string };
}

const allLogs: FakeLog[] = [
  {
    id: 1,
    action: 'venue.update',
    targetType: 'Venue',
    targetId: 10,
    venueId: 10,
    changes: { phone: { from: 'old', to: 'new' } },
    createdAt: new Date('2026-08-07T10:00:00.000Z'),
    actor: { name: 'Менеджер', email: 'manager@example.by' },
  },
  {
    id: 2,
    action: 'installation_work.update',
    targetType: 'InstallationWork',
    targetId: 5,
    venueId: null,
    changes: { defaultPrice: { from: 80, to: 95 } },
    createdAt: new Date('2026-08-07T11:00:00.000Z'),
    actor: { name: null, email: 'admin@example.by' },
  },
];

const findUniqueManager = vi.fn(async ({ where: { id } }: { where: { id: number } }) => managers[id] ?? null);
const findManyAuditLog = vi.fn(async ({ where }: { where: { venueId?: number } }) =>
  allLogs.filter((l) => where.venueId === undefined || l.venueId === where.venueId),
);
const deleteManyAuditLog = vi.fn(async () => ({ count: allLogs.length }));

vi.mock('../prisma', () => ({
  prisma: {
    manager: { findUnique: findUniqueManager },
    auditLog: { findMany: findManyAuditLog, deleteMany: deleteManyAuditLog },
  },
}));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader(id: number) {
  return `Bearer ${signAccessToken(id)}`;
}

beforeEach(() => {
  findUniqueManager.mockClear();
  findManyAuditLog.mockClear();
  deleteManyAuditLog.mockClear();
});

describe('GET /api/audit-logs', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/audit-logs');
    expect(res.status).toBe(401);
  });

  it('CLIENT — недостаточно прав, 403', async () => {
    const res = await request(createApp()).get('/api/audit-logs').set('Authorization', authHeader(7));
    expect(res.status).toBe(403);
  });

  it('MANAGER без заведения — 404', async () => {
    const res = await request(createApp()).get('/api/audit-logs').set('Authorization', authHeader(10));
    expect(res.status).toBe(404);
  });

  it('MANAGER видит только логи своего заведения', async () => {
    const res = await request(createApp()).get('/api/audit-logs').set('Authorization', authHeader(1));

    expect(res.status).toBe(200);
    expect(findManyAuditLog).toHaveBeenCalledWith(expect.objectContaining({ where: { venueId: 10 } }));
    expect(res.body).toEqual([
      {
        id: 1,
        actorName: 'Менеджер',
        actorEmail: 'manager@example.by',
        action: 'venue.update',
        targetType: 'Venue',
        targetId: 10,
        venueId: 10,
        changes: { phone: { from: 'old', to: 'new' } },
        createdAt: '2026-08-07T10:00:00.000Z',
      },
    ]);
  });

  it('ADMIN без ?venueId= — видит все логи', async () => {
    const res = await request(createApp()).get('/api/audit-logs').set('Authorization', authHeader(6));

    expect(res.status).toBe(200);
    expect(findManyAuditLog).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
    expect(res.body).toHaveLength(2);
  });

  it('ADMIN с ?venueId=10 — только логи этого заведения', async () => {
    const res = await request(createApp()).get('/api/audit-logs?venueId=10').set('Authorization', authHeader(6));

    expect(res.status).toBe(200);
    expect(findManyAuditLog).toHaveBeenCalledWith(expect.objectContaining({ where: { venueId: 10 } }));
    expect(res.body).toHaveLength(1);
  });

  it('ADMIN с некорректным ?venueId= — 400', async () => {
    const res = await request(createApp()).get('/api/audit-logs?venueId=abc').set('Authorization', authHeader(6));
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/audit-logs', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).delete('/api/audit-logs');
    expect(res.status).toBe(401);
  });

  it('ADMIN — недостаточно прав, 403 (только SUPER_ADMIN)', async () => {
    const res = await request(createApp()).delete('/api/audit-logs').set('Authorization', authHeader(6));
    expect(res.status).toBe(403);
    expect(deleteManyAuditLog).not.toHaveBeenCalled();
  });

  it('SUPER_ADMIN очищает все логи', async () => {
    const res = await request(createApp()).delete('/api/audit-logs').set('Authorization', authHeader(9));
    expect(res.status).toBe(204);
    expect(deleteManyAuditLog).toHaveBeenCalledWith({});
  });
});
