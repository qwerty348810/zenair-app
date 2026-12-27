import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import type { ImageUploadResponse } from '@zenair/shared';
import { asyncHandler } from '../asyncHandler';
import { requireAuth } from '../auth/middleware';

// mimetype -> расширение сохранённого файла. Только растровые форматы —
// SVG сознательно не принимаем: это не картинка, а исполняемая разметка
// (может нести <script>/onload), безопасно раздавать чужой SVG без
// санитайзера нельзя, а простого логотипа ради этого не стоит.
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!(file.mimetype in ALLOWED_MIME_TO_EXT)) {
      cb(new Error('Разрешены только PNG, JPEG и WebP'));
      return;
    }
    cb(null, true);
  },
});

/**
 * uploadsDir приходит снаружи (см. app.ts) — тот же приём, что и с webDistPath
 * там же: путь считается один раз относительно __dirname бандла, здесь бы это
 * поехало между dev (tsx, src/images) и прод (esbuild, единый dist/index.js).
 */
export function createImagesRouter(uploadsDir: string): Router {
  const imagesRouter = Router();

  // Хост WooCommerce-магазина — единственный источник картинок, которые сюда
  // имеет смысл проксировать (фото товаров, синкнутые в Product.imageUrl, см.
  // products/sync.ts). Читаем из того же WC_API_URL, что и синк, а не хардкодим
  // отдельной строкой — один источник правды.
  function allowedHost(): string {
    const base = process.env.WC_API_URL ?? 'https://zenair.by';
    return new URL(base).hostname;
  }

  /**
   * Прокси картинок с WooCommerce-магазина (другой домен, чем это приложение).
   * Нужен для PNG/PDF-экспорта КП: html-to-image снимает DOM в canvas, а canvas
   * с картинкой на чужом домене без CORS-заголовков считается «испачканным»
   * (tainted) и не читается — картинка либо теряется, либо ломает экспорт
   * целиком. Пропуская запрос через свой же домен, получаем картинку как
   * same-origin вне зависимости от того, шлёт ли WordPress CORS-заголовки.
   *
   * Без requireAuth — те же самые фото уже открыто (без авторизации) отдаются
   * публичным сайтом-магазином, прятать тут нечего; requireAuth и не сработал
   * бы для обычного <img src>/react-pdf, которые не умеют слать заголовок
   * Authorization.
   */
  imagesRouter.get(
    '/proxy',
    asyncHandler(async (req, res) => {
      const raw = req.query.url;
      if (typeof raw !== 'string' || raw.length === 0) {
        res.status(400).json({ error: 'Параметр url обязателен' });
        return;
      }

      let target: URL;
      try {
        target = new URL(raw);
      } catch {
        res.status(400).json({ error: 'Некорректный url' });
        return;
      }

      if (target.protocol !== 'https:' && target.protocol !== 'http:') {
        res.status(400).json({ error: 'Разрешены только http/https' });
        return;
      }
      if (target.hostname !== allowedHost()) {
        res.status(400).json({ error: 'Хост не разрешён' });
        return;
      }

      const upstream = await fetch(target.toString(), { redirect: 'error' }).catch(() => null);
      if (!upstream || !upstream.ok) {
        res.status(502).json({ error: 'Не удалось получить картинку' });
        return;
      }

      res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.send(buffer);
    }),
  );

  /**
   * Загрузка своей картинки (сейчас — логотип заведения, см.
   * VenueProfilePage/VenuesPage). requireAuth без requireRole: сама загрузка
   * не даёт никаких новых прав (это просто «получить url файла»), реальная
   * граница — кому можно ПРИСВОИТЬ этот url заведению — уже проверяется
   * существующими PATCH /api/venue / /api/admin/venues/:id.
   */
  imagesRouter.post(
    '/upload',
    requireAuth,
    (req, res, next) => {
      upload.single('file')(req, res, (err: unknown) => {
        if (err) {
          const message =
            err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
              ? 'Файл слишком большой (максимум 2 МБ)'
              : err instanceof Error
                ? err.message
                : 'Не удалось загрузить файл';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
    },
    asyncHandler(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Файл не передан' });
        return;
      }

      const ext = ALLOWED_MIME_TO_EXT[req.file.mimetype];
      const filename = `${randomUUID()}${ext}`;
      await writeFile(path.join(uploadsDir, filename), req.file.buffer);

      const body: ImageUploadResponse = { url: `/uploads/${filename}` };
      res.json(body);
    }),
  );

  return imagesRouter;
}
