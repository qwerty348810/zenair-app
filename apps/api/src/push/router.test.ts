import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

const upsertSubscription = vi.fn(async () => ({}));
const deleteManySubscription = vi.fn(async () => ({ count: 1 }));

vi.mock('../prisma', () => ({
  prisma: {
    pushSubscription: { upsert: upsertSubscription, deleteMany: deleteManySubscription },
  },
}));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader(id: number) {
  return `Bearer ${signAccessToken(id)}`;
}

const subscribeBody = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
  keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
};

beforeEach(() => {
  upsertSubscription.mockClear();
  deleteManySubscription.mockClear();
});

describe('GET /api/push/vapid-public-key', () => {
  const original = process.env.VAPID_PUBLIC_KEY;

  afterEach(() => {
    process.env.VAPID_PUBLIC_KEY = original;
  });

  it('без настроенного VAPID отвечает 503', async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    const res = await request(createApp()).get('/api/push/vapid-public-key');
    expect(res.status).toBe(503);
  });

  it('с настроенным VAPID отдаёт публичный ключ, без авторизации', async () => {
    process.env.VAPID_PUBLIC_KEY = 'test-public-key';
    process.env.VAPID_PRIVATE_KEY = 'test-private-key';
    const res = await request(createApp()).get('/api/push/vapid-public-key');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ publicKey: 'test-public-key' });
  });
});

describe('POST /api/push/subscribe', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).post('/api/push/subscribe').send(subscribeBody);
    expect(res.status).toBe(401);
  });

  it('некорректное тело — 400', async () => {
    const res = await request(createApp()).post('/api/push/subscribe').set('Authorization', authHeader(3)).send({ endpoint: 'x' });
    expect(res.status).toBe(400);
    expect(upsertSubscription).not.toHaveBeenCalled();
  });

  it('сохраняет подписку за текущим managerId', async () => {
    const res = await request(createApp()).post('/api/push/subscribe').set('Authorization', authHeader(3)).send(subscribeBody);

    expect(res.status).toBe(204);
    expect(upsertSubscription).toHaveBeenCalledWith({
      where: { endpoint: subscribeBody.endpoint },
      create: { managerId: 3, endpoint: subscribeBody.endpoint, p256dh: 'p256dh-key', auth: 'auth-key' },
      update: { managerId: 3, p256dh: 'p256dh-key', auth: 'auth-key' },
    });
  });
});

describe('DELETE /api/push/subscribe', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).delete('/api/push/subscribe').send({ endpoint: subscribeBody.endpoint });
    expect(res.status).toBe(401);
  });

  it('удаляет только свою подписку (managerId из сессии, не из тела)', async () => {
    const res = await request(createApp())
      .delete('/api/push/subscribe')
      .set('Authorization', authHeader(3))
      .send({ endpoint: subscribeBody.endpoint });

    expect(res.status).toBe(204);
    expect(deleteManySubscription).toHaveBeenCalledWith({ where: { endpoint: subscribeBody.endpoint, managerId: 3 } });
  });
});
