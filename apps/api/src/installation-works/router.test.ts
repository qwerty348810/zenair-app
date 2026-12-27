import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

const works = [
  { id: 1, code: 'install_base', title: 'Монтаж оборудования', defaultPrice: 450, isBase: true, sortOrder: 0 },
  { id: 2, code: 'wall_chase', title: 'Штробление стен', defaultPrice: 80, isBase: false, sortOrder: 1 },
];

const findMany = vi.fn(async () => works);

vi.mock('../prisma', () => ({
  prisma: { installationWork: { findMany } },
}));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader() {
  return `Bearer ${signAccessToken(1)}`;
}

describe('GET /api/installation-works', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/installation-works');
    expect(res.status).toBe(401);
  });

  it('возвращает список работ с валидным токеном', async () => {
    const res = await request(createApp()).get('/api/installation-works').set('Authorization', authHeader());

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].isBase).toBe(true);
    expect(res.body[1].code).toBe('wall_chase');
  });
});
