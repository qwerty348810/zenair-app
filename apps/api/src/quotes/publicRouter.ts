import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import type { PublicQuote, QuoteStatus } from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { sendPushToManagers } from '../push/send';
import { rawMarkQuoteViewed, rawSetQuoteDecision } from '../rawDb';

/**
 * Страница КП для заказчика: `/q/:token`, без авторизации. Отдаёт тот же
 * снепшот, что и история менеджера, но уже: внутренняя заметка о клиенте и
 * email автора наружу не уходят (см. publicQuoteSchema в @zenair/shared).
 */
export const publicQuotesRouter = Router();

function toPublicQuote(record: {
  id: number;
  createdAt: Date;
  items: Prisma.JsonValue;
  works: Prisma.JsonValue;
  discount: number;
  prepayment: number;
  guarantee: number;
  delivery: number;
  dayWorks: number;
  total: number;
  venueName: string;
  venueLogoUrl: string | null;
  venuePhone: string;
  venueAddress: string | null;
  status: QuoteStatus;
  client: { name: string; phone: string; address: string | null };
  manager: { name: string | null };
}): PublicQuote {
  return {
    id: record.id,
    createdAt: record.createdAt.toISOString(),
    client: { name: record.client.name, phone: record.client.phone, address: record.client.address },
    // Json-колонки пишутся уже провалидированными при создании КП — тот же
    // приём, что в quotes/router.ts.
    items: record.items as PublicQuote['items'],
    works: record.works as PublicQuote['works'],
    discount: record.discount,
    prepayment: record.prepayment,
    guarantee: record.guarantee,
    delivery: record.delivery,
    dayWorks: record.dayWorks,
    total: record.total,
    venueName: record.venueName,
    venueLogoUrl: record.venueLogoUrl,
    venuePhone: record.venuePhone,
    venueAddress: record.venueAddress,
    managerName: record.manager.name,
    status: record.status,
  };
}

// Токен — ровно 32 hex. Проверяем до похода в базу, чтобы случайные запросы
// по /q/... не превращались в запросы к БД.
function isValidToken(token: string): boolean {
  return /^[0-9a-f]{32}$/.test(token);
}

publicQuotesRouter.get(
  '/:token',
  asyncHandler(async (req, res) => {
    const { token } = req.params;
    if (!isValidToken(token)) {
      res.status(404).json({ error: 'КП не найдено' });
      return;
    }

    const quote = await prisma.quote.findUnique({
      where: { publicToken: token },
      include: {
        client: { select: { name: true, phone: true, address: true } },
        manager: { select: { name: true } },
      },
    });

    if (!quote) {
      res.status(404).json({ error: 'КП не найдено' });
      return;
    }

    // Первое открытие ссылки — то самое «клиент посмотрел», ради чего
    // ссылка и затевалась. Отмечаем только переход SENT → VIEWED: дальше
    // статус уже содержательнее, и повторные заходы его не откатывают.
    // Best-effort: показ документа не должен зависеть от этой записи.
    if (quote.status === 'SENT') {
      // Сырой SQL, не prisma.quote.update — на этом хостинге любой Prisma
      // UPDATE после ALTER TABLE валится с MySQL 1615 (см. rawDb.ts).
      // Показ документа от этой записи не зависит, но молчать нельзя:
      // пустой catch тут уже один раз спрятал именно эту причину.
      void rawMarkQuoteViewed(quote.id).catch((err) =>
        console.error('Не удалось отметить КП просмотренным', err),
      );
    }

    res.json(toPublicQuote(quote));
  }),
);

// Клиент соглашается прямо со страницы КП. Без авторизации — знание токена
// и есть подтверждение, что человеку эту ссылку дали.
publicQuotesRouter.post(
  '/:token/accept',
  asyncHandler(async (req, res) => {
    const { token } = req.params;
    if (!isValidToken(token)) {
      res.status(404).json({ error: 'КП не найдено' });
      return;
    }

    const quote = await prisma.quote.findUnique({
      where: { publicToken: token },
      select: { id: true, status: true, managerId: true, total: true, client: { select: { name: true } } },
    });

    if (!quote) {
      res.status(404).json({ error: 'КП не найдено' });
      return;
    }

    // Уже принято — отвечаем тем же успехом (двойной тап по кнопке не должен
    // выглядеть ошибкой), но второй раз не уведомляем менеджера.
    if (quote.status === 'ACCEPTED') {
      res.json({ status: 'ACCEPTED' });
      return;
    }

    // Менеджер уже отметил отказ — значит с клиентом это проговорили голосом.
    // Молча переписывать такое решение по старой ссылке не даём.
    if (quote.status === 'DECLINED') {
      res.status(409).json({ error: 'Предложение больше не активно, свяжитесь с менеджером' });
      return;
    }

    await rawSetQuoteDecision(quote.id, 'ACCEPTED', null);

    // Автор КП узнаёт о согласии сразу, не заглядывая в историю. Best-effort,
    // как и во всех остальных местах (см. push/send.ts).
    void sendPushToManagers([quote.managerId], {
      title: 'Клиент принял КП',
      body: `${quote.client.name} · ${quote.total} BYN`,
      url: '/history',
    }).catch((err) => console.error('Не удалось отправить push о согласии клиента', err));

    res.json({ status: 'ACCEPTED' });
  }),
);
