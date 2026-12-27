import './env';
import { Prisma, PrismaClient } from '@prisma/client';

// Один клиент на процесс — так рекомендует сама Prisma (иначе плодим пулы соединений).
const basePrisma = new PrismaClient();

// На этом (шаред-)хостинге MySQL 1615 "Prepared statement needs to be
// re-prepared" вылетает детерминированно на каждый write в Manager (см.
// PROGRESS.md 2026-08-08) — сервер инвалидирует подготовленные выражения
// при вытеснении table cache (общий на весь MySQL-инстанс, шарится между
// клиентами хостера, вне нашего контроля), а движок Prisma, в отличие от
// обычных MySQL-клиентов, не перепоготавливает и не повторяет запрос сам.
// Ретраим здесь ровно так, как должен был бы клиент MySQL: один раз,
// без задержки — если 1615 действительно означает "просто попробуй снова
// с чистым prepare", второй запрос должен пройти.
export const prisma = basePrisma.$extends({
  query: {
    async $allOperations({ args, query }) {
      try {
        return await query(args);
      } catch (err) {
        if (err instanceof Prisma.PrismaClientUnknownRequestError && err.message.includes('re-prepared')) {
          return query(args);
        }
        throw err;
      }
    },
  },
});
