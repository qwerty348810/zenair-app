import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

interface FakeManager {
  id: number;
  email: string;
  name: string | null;
  role: string;
  active: boolean;
  venueId: number | null;
}

const managers: Record<number, FakeManager> = {
  1: { id: 1, email: 'manager1@example.by', name: 'Менеджер Один', role: 'MANAGER', active: true, venueId: 10 },
  2: { id: 2, email: 'manager2@example.by', name: 'Менеджер Два', role: 'MANAGER', active: true, venueId: 20 },
  3: { id: 3, email: 'installer@example.by', name: 'Пётр Монтажников', role: 'INSTALLER', active: true, venueId: 10 },
  6: { id: 6, email: 'admin@example.by', name: null, role: 'ADMIN', active: true, venueId: null },
  7: { id: 7, email: 'client@example.by', name: null, role: 'CLIENT', active: true, venueId: 10 },
  8: { id: 8, email: 'homeless-manager@example.by', name: null, role: 'MANAGER', active: true, venueId: null },
};

const now = new Date();

interface FakeQuote {
  id: number;
  managerId: number;
  total: number;
  createdAt: Date;
  items: { name: string; price: number; qty: number }[];
  manager: { name: string | null; email: string; venueId: number | null; venue: { id: number; name: string } | null };
}

const allQuotes: FakeQuote[] = [
  {
    id: 1,
    managerId: 1,
    total: 1200,
    createdAt: now,
    items: [{ name: 'Кондиционер X', price: 1000, qty: 1 }],
    manager: { name: 'Менеджер Один', email: 'manager1@example.by', venueId: 10, venue: { id: 10, name: 'ZenAir Центр' } },
  },
  {
    id: 2,
    managerId: 1,
    total: 800,
    createdAt: now,
    items: [{ name: 'Кондиционер Y', price: 800, qty: 1 }],
    manager: { name: 'Менеджер Один', email: 'manager1@example.by', venueId: 10, venue: { id: 10, name: 'ZenAir Центр' } },
  },
  {
    id: 3,
    managerId: 2,
    total: 2000,
    createdAt: now,
    items: [{ name: 'Кондиционер X', price: 1000, qty: 2 }],
    manager: { name: 'Менеджер Два', email: 'manager2@example.by', venueId: 20, venue: { id: 20, name: 'ZenAir Юг' } },
  },
  {
    id: 4,
    managerId: 6,
    total: 500,
    createdAt: now,
    items: [],
    manager: { name: null, email: 'admin@example.by', venueId: null, venue: null },
  },
];

interface FakeJob {
  venueId: number;
  status: string;
  installerId: number;
  installer: { name: string | null; email: string };
  scheduledAt: Date | null;
  createdAt: Date;
}

const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

const allJobs: FakeJob[] = [
  { venueId: 10, status: 'DONE', installerId: 3, installer: { name: 'Пётр Монтажников', email: 'installer@example.by' }, scheduledAt: yesterday, createdAt: now },
  { venueId: 10, status: 'ASSIGNED', installerId: 3, installer: { name: 'Пётр Монтажников', email: 'installer@example.by' }, scheduledAt: yesterday, createdAt: now },
  { venueId: 10, status: 'CANCELLED', installerId: 3, installer: { name: 'Пётр Монтажников', email: 'installer@example.by' }, scheduledAt: null, createdAt: now },
  { venueId: 20, status: 'DONE', installerId: 4, installer: { name: null, email: 'installer2@example.by' }, scheduledAt: null, createdAt: now },
];

const findUniqueManager = vi.fn(async ({ where: { id } }: { where: { id: number } }) => managers[id] ?? null);

const findManyQuote = vi.fn(async ({ where }: { where: { manager?: { venueId: number } } }) => {
  const wantVenueId = where.manager?.venueId;
  return allQuotes.filter((q) => wantVenueId === undefined || q.manager.venueId === wantVenueId);
});

const findManyJob = vi.fn(async ({ where }: { where: { venueId?: number } }) =>
  allJobs.filter((j) => where.venueId === undefined || j.venueId === where.venueId),
);

const countJob = vi.fn(async ({ where }: { where: { venueId?: number; scheduledAt?: { lt: Date } } }) =>
  allJobs.filter(
    (j) =>
      (where.venueId === undefined || j.venueId === where.venueId) &&
      !['DONE', 'CANCELLED'].includes(j.status) &&
      j.scheduledAt != null &&
      where.scheduledAt &&
      j.scheduledAt < where.scheduledAt.lt,
  ).length,
);

vi.mock('../prisma', () => ({
  prisma: {
    manager: { findUnique: findUniqueManager },
    quote: { findMany: findManyQuote },
    job: { findMany: findManyJob, count: countJob },
  },
}));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader(id: number) {
  return `Bearer ${signAccessToken(id)}`;
}

beforeEach(() => {
  findUniqueManager.mockClear();
  findManyQuote.mockClear();
  findManyJob.mockClear();
  countJob.mockClear();
});

describe('GET /api/analytics', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/analytics');
    expect(res.status).toBe(401);
  });

  it('INSTALLER — недостаточно прав, 403', async () => {
    const res = await request(createApp()).get('/api/analytics').set('Authorization', authHeader(3));
    expect(res.status).toBe(403);
  });

  it('CLIENT — недостаточно прав, 403', async () => {
    const res = await request(createApp()).get('/api/analytics').set('Authorization', authHeader(7));
    expect(res.status).toBe(403);
  });

  it('MANAGER без заведения — 404', async () => {
    const res = await request(createApp()).get('/api/analytics').set('Authorization', authHeader(8));
    expect(res.status).toBe(404);
  });

  it('MANAGER видит только своё заведение', async () => {
    const res = await request(createApp()).get('/api/analytics').set('Authorization', authHeader(1));

    expect(res.status).toBe(200);
    expect(findManyQuote).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ manager: { venueId: 10 } }) }));
    expect(findManyJob).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ venueId: 10 }) }));

    expect(res.body.quotes.count).toBe(2);
    expect(res.body.quotes.total).toBe(2000);
    expect(res.body.quotes.averageCheck).toBe(1000);
    expect(res.body.quotes.daily).toHaveLength(30);
    expect(res.body.quotes.daily.reduce((s: number, d: { quoteCount: number }) => s + d.quoteCount, 0)).toBe(2);

    expect(res.body.jobs.byStatus).toEqual({ ASSIGNED: 1, EN_ROUTE: 0, ON_SITE: 0, DONE: 1, CANCELLED: 1 });
    expect(res.body.jobs.overdueCount).toBe(1);
    expect(res.body.jobs.cancelledRate).toBeCloseTo((1 / 3) * 100);

    expect(res.body.conversion).toEqual({ quoteCount: 2, jobCount: 3, rate: 150 });

    expect(res.body.topManagers).toEqual([{ label: 'Менеджер Один', count: 2, total: 2000 }]);
    expect(res.body.topInstallers).toEqual([{ label: 'Пётр Монтажников', count: 1 }]);
    expect(res.body.topProducts).toEqual(
      expect.arrayContaining([
        { label: 'Кондиционер X', count: 1, total: 1000 },
        { label: 'Кондиционер Y', count: 1, total: 800 },
      ]),
    );
    // Своё заведение не сравнивают само с собой.
    expect(res.body.topVenues).toEqual([]);
  });

  it('чужое заведение (MANAGER id 2) — свои цифры, не пересекаются с первым', async () => {
    const res = await request(createApp()).get('/api/analytics').set('Authorization', authHeader(2));

    expect(res.status).toBe(200);
    expect(res.body.quotes.count).toBe(1);
    expect(res.body.quotes.total).toBe(2000);
    expect(res.body.jobs.byStatus.DONE).toBe(1);
  });

  it('ADMIN без ?venueId= — общая аналитика по всем заведениям, topVenues заполнен', async () => {
    const res = await request(createApp()).get('/api/analytics').set('Authorization', authHeader(6));

    expect(res.status).toBe(200);
    expect(findManyQuote.mock.calls[0][0].where.manager).toBeUndefined();
    expect(res.body.quotes.count).toBe(4);
    expect(res.body.quotes.total).toBe(4500);
    expect(res.body.topVenues).toEqual(
      expect.arrayContaining([
        { label: 'ZenAir Центр', count: 2, total: 2000 },
        { label: 'ZenAir Юг', count: 1, total: 2000 },
      ]),
    );
    // Квота ADMIN (managerId 6) без venueId не попадает ни в одно заведение.
    expect(res.body.topVenues).toHaveLength(2);
  });

  it('ADMIN с ?venueId=10 — дриллдаун в конкретное заведение, topVenues пуст', async () => {
    const res = await request(createApp()).get('/api/analytics?venueId=10').set('Authorization', authHeader(6));

    expect(res.status).toBe(200);
    expect(findManyQuote).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ manager: { venueId: 10 } }) }));
    expect(res.body.quotes.count).toBe(2);
    expect(res.body.topVenues).toEqual([]);
  });

  it('ADMIN с некорректным ?venueId= — 400', async () => {
    const res = await request(createApp()).get('/api/analytics?venueId=abc').set('Authorization', authHeader(6));
    expect(res.status).toBe(400);
  });
});
