import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import path from 'node:path';
import { readFile, unlink } from 'node:fs/promises';

const { createApp } = await import('../app');
const { signAccessToken } = await import('../auth/jwt');

function authHeader(id: number) {
  return `Bearer ${signAccessToken(id)}`;
}

describe('GET /api/images/proxy', () => {
  const originalFetch = global.fetch;
  const originalWcApiUrl = process.env.WC_API_URL;

  beforeEach(() => {
    process.env.WC_API_URL = 'https://zenair.by';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env.WC_API_URL = originalWcApiUrl;
    vi.restoreAllMocks();
  });

  it('без url отвечает 400', async () => {
    const res = await request(createApp()).get('/api/images/proxy');
    expect(res.status).toBe(400);
  });

  it('отклоняет хост, отличный от WooCommerce-магазина', async () => {
    const res = await request(createApp()).get('/api/images/proxy').query({ url: 'https://evil.example/x.png' });
    expect(res.status).toBe(400);
  });

  it('отклоняет некорректный url', async () => {
    const res = await request(createApp()).get('/api/images/proxy').query({ url: 'not-a-url' });
    expect(res.status).toBe(400);
  });

  it('проксирует картинку с разрешённого хоста', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    global.fetch = vi.fn(async () => ({
      ok: true,
      headers: new Headers({ 'content-type': 'image/png' }),
      arrayBuffer: async () => bytes.buffer,
    })) as unknown as typeof fetch;

    const res = await request(createApp())
      .get('/api/images/proxy')
      .query({ url: 'https://zenair.by/wp-content/uploads/photo.png' });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(Buffer.from(res.body)).toEqual(Buffer.from(bytes));
  });

  it('отвечает 502, если апстрим не отдал 200', async () => {
    global.fetch = vi.fn(async () => ({ ok: false })) as unknown as typeof fetch;

    const res = await request(createApp())
      .get('/api/images/proxy')
      .query({ url: 'https://zenair.by/wp-content/uploads/missing.png' });

    expect(res.status).toBe(502);
  });
});

describe('POST /api/images/upload', () => {
  // 1x1 px PNG — реальный валидный файл, а не произвольные байты.
  const PNG_1X1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  const writtenUrls: string[] = [];

  afterEach(async () => {
    await Promise.all(
      writtenUrls
        .splice(0)
        .map((url) => unlink(path.resolve(__dirname, '../../uploads', path.basename(url))).catch(() => undefined)),
    );
  });

  it('без токена отвечает 401', async () => {
    const res = await request(createApp()).post('/api/images/upload').attach('file', PNG_1X1, 'logo.png');
    expect(res.status).toBe(401);
  });

  it('сохраняет PNG и отдаёт url под /uploads/', async () => {
    const res = await request(createApp())
      .post('/api/images/upload')
      .set('Authorization', authHeader(1))
      .attach('file', PNG_1X1, 'logo.png');

    expect(res.status).toBe(200);
    expect(res.body.url).toMatch(/^\/uploads\/[\w-]+\.png$/);
    writtenUrls.push(res.body.url);

    const saved = await readFile(path.resolve(__dirname, '../../uploads', path.basename(res.body.url)));
    expect(saved.equals(PNG_1X1)).toBe(true);
  });

  it('без файла отвечает 400', async () => {
    const res = await request(createApp()).post('/api/images/upload').set('Authorization', authHeader(1));
    expect(res.status).toBe(400);
  });

  it('отклоняет неразрешённый формат (не PNG/JPEG/WebP)', async () => {
    const res = await request(createApp())
      .post('/api/images/upload')
      .set('Authorization', authHeader(1))
      .attach('file', Buffer.from('not an image'), { filename: 'evil.svg', contentType: 'image/svg+xml' });

    expect(res.status).toBe(400);
  });

  it('отклоняет файл больше 2 МБ', async () => {
    const big = Buffer.alloc(2 * 1024 * 1024 + 1);
    const res = await request(createApp())
      .post('/api/images/upload')
      .set('Authorization', authHeader(1))
      .attach('file', big, { filename: 'huge.png', contentType: 'image/png' });

    expect(res.status).toBe(400);
  });
});
