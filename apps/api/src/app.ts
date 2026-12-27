import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { ErrorRequestHandler } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import type { HealthResponse } from '@zenair/shared';
import { authRouter } from './auth/router';
import { productsRouter } from './products/router';
import { installationWorksRouter } from './installation-works/router';
import { quotesRouter } from './quotes/router';
import { publicQuotesRouter } from './quotes/publicRouter';
import { customersRouter } from './customers/router';
import { adminRouter } from './admin/router';
import { venueRouter } from './venue/router';
import { createImagesRouter } from './images/router';
import { jobsRouter } from './jobs/router';
import { analyticsRouter } from './analytics/router';
import { pushRouter } from './push/router';
import { auditLogsRouter } from './audit/router';
import { promosRouter } from './promos/router';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// В деве этого пути нет (фронт крутится на отдельном Vite dev-сервере) —
// он появляется только после `npm run build` на хостинге.
const webDistPath = path.resolve(__dirname, '../../web/dist');
// Панель управления (apps/pu) — второй, независимо собираемый SPA-бандл,
// раздаётся из-под того же Express-процесса под путём /pu (см. её
// vite.config.ts, base: '/pu/'). Тот же домен → refresh-cookie общая с
// основным приложением, отдельного логина заново вводить не нужно.
const puDistPath = path.resolve(__dirname, '../../pu/dist');
// apps/installer — третий независимо собираемый SPA-бандл (см. её
// vite.config.ts, base: '/installer/'), тот же приём, что у apps/pu.
const installerDistPath = path.resolve(__dirname, '../../installer/dist');
// apps/terminal — четвёртый (см. её vite.config.ts, base: '/terminal/').
const terminalDistPath = path.resolve(__dirname, '../../terminal/dist');
// Загруженные пользователем картинки (сейчас — логотип заведения, см.
// images/router.ts createImagesRouter). Сознательно не под web/dist — тот
// целиком перезаписывается при каждом деплое фронтенда (см. DEPLOY.md), а
// эта директория должна пережить сколько угодно деплоев. В гитигноре, на
// сервере создаётся сама при первом старте.
const uploadsDir = path.resolve(__dirname, '../uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

/**
 * Фабрика Express-приложения. Отдельно от запуска сервера (index.ts),
 * чтобы тесты могли поднять приложение без реального прослушивания порта.
 */
// Все 4 фронта раздаются этим же Express-процессом с того же домена
// (см. static ниже) — кросс-origin вызовы к /api в проде не нужны вовсе,
// а Vite dev-серверы (5173-5176) ходят в API через собственный proxy (см.
// их vite.config.ts). Список — только на случай прямого обращения к
// dev-серверу API в обход прокси.
const allowedOrigins = [
  'https://app.zenair.by',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:5176',
];

export function createApp() {
  const app = express();
  // За приложением стоит ровно один прокси — nginx на том же хосте (связь
  // через unix-сокет, см. DEPLOY.md), поэтому доверяем одному хопу, а не
  // всей цепочке: с `true` клиент мог бы подделать X-Forwarded-For и
  // подсунуть любой «свой» IP лимитеру входа.
  app.set('trust proxy', 1);
  // CSP/COEP выключены сознательно: фото товаров в КП грузятся с чужого
  // origin (zenair.by, см. ARCHITECTURE.md), у него нет CORP-заголовков —
  // дефолтный COEP их бы заблокировал. Настраивать точечно, когда дойдут
  // руки, не сейчас вместе с остальным периметром.
  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  app.use(cors({ origin: allowedOrigins, credentials: true }));
  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = { status: 'ok', service: 'api' };
    res.json(body);
  });

  app.use('/api/auth', authRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/installation-works', installationWorksRouter);
  app.use('/api/quotes', quotesRouter);
  // Без requireAuth — страницу КП открывает заказчик по ссылке (см. publicRouter.ts).
  app.use('/api/public/quotes', publicQuotesRouter);
  app.use('/api/customers', customersRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/venue', venueRouter);
  app.use('/api/images', createImagesRouter(uploadsDir));
  app.use('/api/jobs', jobsRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/push', pushRouter);
  app.use('/api/audit-logs', auditLogsRouter);
  app.use('/api/promos', promosRouter);

  // Несуществующий /api/* — это 404 от API, а не SPA-страница на клиенте.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Не найдено' });
  });

  // Раздача файлов, загруженных через POST /api/images/upload.
  app.use('/uploads', express.static(uploadsDir));

  // /pu, /installer, /terminal — раньше общего catch-all по apps/web ниже,
  // иначе тот перехватит их запросы первым (он матчит вообще всё через '*').
  if (fs.existsSync(puDistPath)) {
    app.use('/pu', express.static(puDistPath));
    app.get('/pu/*', (_req, res) => {
      res.sendFile(path.join(puDistPath, 'index.html'));
    });
  }

  if (fs.existsSync(installerDistPath)) {
    app.use('/installer', express.static(installerDistPath));
    app.get('/installer/*', (_req, res) => {
      res.sendFile(path.join(installerDistPath, 'index.html'));
    });
  }

  if (fs.existsSync(terminalDistPath)) {
    app.use('/terminal', express.static(terminalDistPath));
    app.get('/terminal/*', (_req, res) => {
      res.sendFile(path.join(terminalDistPath, 'index.html'));
    });
  }

  if (fs.existsSync(webDistPath)) {
    app.use(express.static(webDistPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(webDistPath, 'index.html'));
    });
  }

  // Последний обработчик: без него упавший запрос (например, обрыв связи с БД)
  // становится unhandled rejection и роняет весь процесс, а не просто отвечает 500.
  const handleError: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  };
  app.use(handleError);

  return app;
}
