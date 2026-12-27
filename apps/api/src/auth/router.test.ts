import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';

interface FakeManager {
  id: number;
  email: string;
  passwordHash: string;
  pin: string | null;
  name: string | null;
  role: 'CLIENT' | 'INSTALLER' | 'MANAGER' | 'ADMIN' | 'SUPER_ADMIN';
  active: boolean;
  venueId: number | null;
  createdAt: Date;
  // Тестовые учётки по умолчанию ни к одному заведению не привязаны — мок
  // findUnique игнорирует include: { venue: true } и просто отдаёт это поле
  // как есть (см. auth/router.ts — venue часть ответа /login, /me, /refresh,
  // /pin-login). Кроме terminal-bind/pin-candidates — там реальный venueId.
  venue: null;
}

interface FakeVenue {
  id: number;
  name: string;
}

let managers: FakeManager[] = [];
let venues: FakeVenue[] = [{ id: 10, name: 'ZenAir Центр' }];
let nextId = 1;

// Регистрации больше нет (см. PLAN.md, «Этап 11» — заводит только ADMIN/SUPER_ADMIN
// через ПУ), поэтому тестовые учётки заводим напрямую в замоканное хранилище, минуя
// HTTP, а не через ранее существовавший POST /auth/register.
vi.mock('../prisma', () => ({
  prisma: {
    manager: {
      findUnique: vi.fn(async ({ where }: { where: { email?: string; id?: number } }) => {
        if (where.email !== undefined) {
          return managers.find((m) => m.email === where.email) ?? null;
        }
        return managers.find((m) => m.id === where.id) ?? null;
      }),
      findMany: vi.fn(async ({ where }: { where: { venueId: number; active: boolean; pin: { not: null } } }) =>
        managers.filter((m) => m.venueId === where.venueId && m.active === where.active && m.pin !== null),
      ),
      update: vi.fn(async ({ where: { id }, data }: { where: { id: number }; data: { pin?: string } }) => {
        const manager = managers.find((m) => m.id === id)!;
        Object.assign(manager, data);
        return manager;
      }),
    },
    venue: {
      findUnique: vi.fn(async ({ where: { id } }: { where: { id: number } }) => venues.find((v) => v.id === id) ?? null),
    },
  },
}));

const { createApp } = await import('../app');
const { hashPassword } = await import('./password');

beforeEach(() => {
  managers = [];
  venues = [{ id: 10, name: 'ZenAir Центр' }];
  nextId = 1;
});

async function seedManager(overrides: {
  email?: string;
  password?: string;
  pin?: string;
  name?: string | null;
  role?: FakeManager['role'];
  active?: boolean;
  venueId?: number | null;
} = {}): Promise<{ manager: FakeManager; password: string; pin?: string }> {
  const password = overrides.password ?? 'password123';
  const manager: FakeManager = {
    id: nextId++,
    email: overrides.email ?? 'a@b.com',
    passwordHash: await hashPassword(password),
    pin: overrides.pin ? await hashPassword(overrides.pin) : null,
    name: overrides.name ?? null,
    role: overrides.role ?? 'MANAGER',
    active: overrides.active ?? true,
    venueId: overrides.venueId ?? null,
    createdAt: new Date(),
    venue: null,
  };
  managers.push(manager);
  return { manager, password, pin: overrides.pin };
}

describe('POST /api/auth/login', () => {
  it('пускает с верным паролем и ставит refresh-cookie', async () => {
    const { manager, password } = await seedManager();

    const res = await request(createApp()).post('/api/auth/login').send({ email: manager.email, password });

    expect(res.status).toBe(200);
    expect(res.body.manager).toEqual({ id: manager.id, email: manager.email, name: null, role: 'MANAGER', venue: null });
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.headers['set-cookie']?.[0]).toMatch(/^refreshToken=/);
  });

  it('отклоняет неверный пароль', async () => {
    const { manager } = await seedManager();

    const res = await request(createApp())
      .post('/api/auth/login')
      .send({ email: manager.email, password: 'wrong-password' });

    expect(res.status).toBe(401);
  });

  it('отклоняет несуществующий email', async () => {
    const res = await request(createApp())
      .post('/api/auth/login')
      .send({ email: 'nobody@b.com', password: 'password123' });

    expect(res.status).toBe(401);
  });

  it('отклоняет отключённую учётку даже с верным паролем', async () => {
    const { manager, password } = await seedManager({ active: false });

    const res = await request(createApp()).post('/api/auth/login').send({ email: manager.email, password });

    expect(res.status).toBe(401);
  });
});

describe('GET /api/auth/me', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('с валидным access-токеном возвращает менеджера с ролью', async () => {
    const { manager, password } = await seedManager({ role: 'SUPER_ADMIN' });
    const app = createApp();
    const loginRes = await request(app).post('/api/auth/login').send({ email: manager.email, password });

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${loginRes.body.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: manager.id, email: manager.email, name: null, role: 'SUPER_ADMIN', venue: null });
  });
});

describe('POST /api/auth/refresh', () => {
  it('без cookie отвечает 401', async () => {
    const res = await request(createApp()).post('/api/auth/refresh');
    expect(res.status).toBe(401);
  });

  it('с валидной refresh-cookie выдаёт новый accessToken', async () => {
    const { manager, password } = await seedManager();
    const app = createApp();
    const loginRes = await request(app).post('/api/auth/login').send({ email: manager.email, password });
    const cookie = loginRes.headers['set-cookie'][0];

    const res = await request(app).post('/api/auth/refresh').set('Cookie', cookie);

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
  });
});

describe('POST /api/auth/terminal-bind', () => {
  it('MANAGER своего заведения — 200, venueId/venueName, без cookie/токена', async () => {
    const { manager, password } = await seedManager({ venueId: 10 });

    const res = await request(createApp()).post('/api/auth/terminal-bind').send({ email: manager.email, password });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ venueId: 10, venueName: 'ZenAir Центр' });
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('неверный пароль — 401', async () => {
    const { manager } = await seedManager({ venueId: 10 });

    const res = await request(createApp())
      .post('/api/auth/terminal-bind')
      .send({ email: manager.email, password: 'wrong' });

    expect(res.status).toBe(401);
  });

  it('ADMIN (нет своего venueId) — 403', async () => {
    const { manager, password } = await seedManager({ role: 'ADMIN', venueId: null });

    const res = await request(createApp()).post('/api/auth/terminal-bind').send({ email: manager.email, password });

    expect(res.status).toBe(403);
  });

  it('CLIENT своего заведения — 403 (только MANAGER)', async () => {
    const { manager, password } = await seedManager({ role: 'CLIENT', venueId: 10 });

    const res = await request(createApp()).post('/api/auth/terminal-bind').send({ email: manager.email, password });

    expect(res.status).toBe(403);
  });
});

describe('GET /api/auth/pin-candidates', () => {
  it('некорректный venueId — 400', async () => {
    const res = await request(createApp()).get('/api/auth/pin-candidates?venueId=abc');
    expect(res.status).toBe(400);
  });

  it('отдаёт только активных с заданным PIN этого заведения', async () => {
    await seedManager({ email: 'with-pin@b.com', pin: '1234', venueId: 10, name: 'С пином' });
    await seedManager({ email: 'no-pin@b.com', venueId: 10, name: 'Без пина' });
    await seedManager({ email: 'other-venue@b.com', pin: '1234', venueId: 20, name: 'Чужое заведение' });
    await seedManager({ email: 'inactive@b.com', pin: '1234', venueId: 10, active: false, name: 'Неактивный' });

    const res = await request(createApp()).get('/api/auth/pin-candidates?venueId=10');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: expect.any(Number), name: 'С пином', email: 'with-pin@b.com' }]);
  });
});

describe('POST /api/auth/pin-login', () => {
  it('верный PIN — 200, обычная сессия с cookie', async () => {
    const { manager } = await seedManager({ pin: '1234', venueId: 10 });

    const res = await request(createApp()).post('/api/auth/pin-login').send({ managerId: manager.id, pin: '1234' });

    expect(res.status).toBe(200);
    expect(res.body.manager).toEqual(expect.objectContaining({ id: manager.id, email: manager.email }));
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.headers['set-cookie']?.[0]).toMatch(/^refreshToken=/);
  });

  it('неверный PIN — 401', async () => {
    const { manager } = await seedManager({ pin: '1234', venueId: 10 });

    const res = await request(createApp()).post('/api/auth/pin-login').send({ managerId: manager.id, pin: '9999' });

    expect(res.status).toBe(401);
  });

  it('PIN не задан у аккаунта — 401', async () => {
    const { manager } = await seedManager({ venueId: 10 });

    const res = await request(createApp()).post('/api/auth/pin-login').send({ managerId: manager.id, pin: '1234' });

    expect(res.status).toBe(401);
  });

  it('неактивная учётка — 401 даже с верным PIN', async () => {
    const { manager } = await seedManager({ pin: '1234', venueId: 10, active: false });

    const res = await request(createApp()).post('/api/auth/pin-login').send({ managerId: manager.id, pin: '1234' });

    expect(res.status).toBe(401);
  });
});

describe('PATCH /api/auth/pin', () => {
  it('без токена — 401', async () => {
    const res = await request(createApp()).patch('/api/auth/pin').send({ pin: '1234' });
    expect(res.status).toBe(401);
  });

  it('задаёт PIN себе, дальше можно войти по нему через pin-login', async () => {
    const { manager, password } = await seedManager({ venueId: 10 });
    const app = createApp();
    const loginRes = await request(app).post('/api/auth/login').send({ email: manager.email, password });

    const setPinRes = await request(app)
      .patch('/api/auth/pin')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
      .send({ pin: '4321' });
    expect(setPinRes.status).toBe(204);

    const pinLoginRes = await request(app).post('/api/auth/pin-login').send({ managerId: manager.id, pin: '4321' });
    expect(pinLoginRes.status).toBe(200);
  });

  it('некорректный формат PIN (не 4 цифры) — 400', async () => {
    const { manager, password } = await seedManager();
    const app = createApp();
    const loginRes = await request(app).post('/api/auth/login').send({ email: manager.email, password });

    const res = await request(app)
      .patch('/api/auth/pin')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
      .send({ pin: '12' });

    expect(res.status).toBe(400);
  });
});
