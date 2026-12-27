import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

const products = [
  {
    id: 1,
    wcId: 9001 as number | null,
    sku: 'A1',
    name: 'Gree Amber Prestige GWH09YE',
    brand: 'Gree',
    series: 'Amber Prestige',
    price: 1350,
    imageUrl: null,
    attributes: { inverter: true } as Record<string, unknown>,
    active: true,
  },
  {
    id: 2,
    wcId: 9006 as number | null,
    sku: 'B1',
    name: 'TCL X-Fresh TAC-09CHSD',
    brand: 'TCL',
    series: 'X-Fresh',
    price: 1080,
    imageUrl: null,
    attributes: { inverter: true } as Record<string, unknown>,
    active: true,
  },
];

const findMany = vi.fn(async ({ where }: { where: { brand?: string; series?: string } }) =>
  products.filter((p) => (where.brand ? p.brand === where.brand : true) && (where.series ? p.series === where.series : true)),
);
const findUniqueManager = vi.fn(async (): Promise<{ venueId: number | null }> => ({ venueId: 10 }));

vi.mock('../prisma', () => ({
  prisma: { product: { findMany }, manager: { findUnique: findUniqueManager } },
}));

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader() {
  return `Bearer ${signAccessToken(1)}`;
}

describe('GET /api/products', () => {
  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).get('/api/products');
    expect(res.status).toBe(401);
  });

  it('возвращает список товаров с валидным токеном', async () => {
    const res = await request(createApp()).get('/api/products').set('Authorization', authHeader());

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].brand).toBe('Gree');
  });

  it('фильтрует каталог по venueId менеджера', async () => {
    await request(createApp()).get('/api/products').set('Authorization', authHeader());

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ venueId: 10 }) }),
    );
  });

  it('у ADMIN/SUPER_ADMIN без venueId не фильтрует по заведению', async () => {
    findUniqueManager.mockResolvedValueOnce({ venueId: null });

    await request(createApp()).get('/api/products').set('Authorization', authHeader());

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.not.objectContaining({ venueId: expect.anything() }) }));
  });

  it('фильтрует по бренду', async () => {
    const res = await request(createApp())
      .get('/api/products?brand=TCL')
      .set('Authorization', authHeader());

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].brand).toBe('TCL');
  });

  it('дополняет старую копию каталога ссылкой и потреблением из источника, сохраняя её цену', async () => {
    findMany.mockResolvedValueOnce([{ ...products[0]!, id: 3, wcId: null, price: 777, attributes: { area: '25–35 м²' } }]);
    findMany.mockResolvedValueOnce([{ ...products[0]!, attributes: {
      productUrl: 'https://zenair.by/product/gree-test/', consumptionCoolKw: '0,82', consumptionHeatKw: '0,95',
    } }]);

    const res = await request(createApp()).get('/api/products').set('Authorization', authHeader());

    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({ price: 777, attributes: {
      area: '25–35 м²', productUrl: 'https://zenair.by/product/gree-test/',
      consumptionCoolKw: '0,82', consumptionHeatKw: '0,95',
    } });
  });
});
