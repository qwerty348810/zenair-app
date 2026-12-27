import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import {
  normalizePhoneKey,
  quoteCreateSchema,
  quoteDecisionSchema,
  DEFAULT_COMPANY,
  type Quote,
  type QuoteHistoryItem,
  type QuoteDetail,
  type QuoteStatus,
} from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth } from '../auth/middleware';
import { rawRefreshCustomer, rawSetQuoteDecision } from '../rawDb';

export const quotesRouter = Router();

// Токен публичной ссылки (см. Quote.publicToken). 16 байт — перебрать
// адрес чужого КП нереально; выдаём сразу при создании, отдельного UPDATE
// «включить ссылку» нет.
function newPublicToken(): string {
  return randomBytes(16).toString('hex');
}

function toQuote(record: {
  id: number;
  clientId: number;
  total: number;
  createdAt: Date;
  publicToken: string | null;
}): Quote {
  return {
    id: record.id,
    clientId: record.clientId,
    total: record.total,
    createdAt: record.createdAt.toISOString(),
    publicToken: record.publicToken,
  };
}

function toQuoteHistoryItem(record: {
  id: number;
  total: number;
  createdAt: Date;
  status: QuoteStatus;
  client: { name: string; phone: string };
  manager: { name: string | null; email: string };
}): QuoteHistoryItem {
  return {
    id: record.id,
    clientName: record.client.name,
    clientPhone: record.client.phone,
    total: record.total,
    createdAt: record.createdAt.toISOString(),
    managerName: record.manager.name,
    managerEmail: record.manager.email,
    status: record.status,
  };
}

function toQuoteDetail(record: {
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
  publicToken: string | null;
  clientId: number;
  status: QuoteStatus;
  viewedAt: Date | null;
  decidedAt: Date | null;
  declineReason: string | null;
  client: { name: string; phone: string; address: string | null; notes: string | null };
  manager: { name: string | null; email: string };
}): QuoteDetail {
  return {
    id: record.id,
    createdAt: record.createdAt.toISOString(),
    client: record.client,
    // items/works — Json-колонки, пишутся уже провалидированными Zod'ом при
    // POST (см. ниже), поэтому на чтение просто приводим тип, а не парсим
    // заново — тот же приём, что и с ProductAttributes в products/router.ts.
    items: record.items as QuoteDetail['items'],
    works: record.works as QuoteDetail['works'],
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
    managerEmail: record.manager.email,
    publicToken: record.publicToken,
    clientId: record.clientId,
    status: record.status,
    viewedAt: record.viewedAt?.toISOString() ?? null,
    decidedAt: record.decidedAt?.toISOString() ?? null,
    declineReason: record.declineReason,
  };
}

// История КП — документы заведения (см. ARCHITECTURE.md), а не личные
// заметки автора: видно всё, что создали все сотрудники текущего venueId,
// не только свои. Quote не хранит venueId напрямую — скоуп через текущий
// venueId автора (relation-фильтр по manager.venueId), тот же принцип, что
// и в products/router.ts. У ADMIN/SUPER_ADMIN venueId нет — фильтр не
// применяется, видят всё.
quotesRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const manager = await prisma.manager.findUnique({ where: { id: req.managerId }, select: { venueId: true } });
    const quotes = await prisma.quote.findMany({
      where: manager?.venueId ? { manager: { venueId: manager.venueId } } : {},
      include: { client: true, manager: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(quotes.map(toQuoteHistoryItem));
  }),
);

// Полный снепшот для просмотра/повторного скачивания (см. QuoteDetailPage.tsx
// на фронте). Скоуп тот же, что у списка (venueId автора), но здесь id из
// URL контролирует клиент — не раскрываем существование чужого КП, поэтому
// несовпадение venueId отвечает 404, а не 403 (тот же приём, что в
// venue/usersRouter.ts).
quotesRouter.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const manager = await prisma.manager.findUnique({ where: { id: req.managerId }, select: { venueId: true } });
    const quote = await prisma.quote.findUnique({
      where: { id },
      include: { client: true, manager: { select: { name: true, email: true, venueId: true } } },
    });

    if (!quote || (manager?.venueId != null && quote.manager.venueId !== manager.venueId)) {
      res.status(404).json({ error: 'КП не найдено' });
      return;
    }

    res.json(toQuoteDetail(quote));
  }),
);

// Решение по КП со слов менеджера: клиент согласился по телефону или
// отказался (тогда обязательно с причиной — см. quoteDecisionSchema). Своё
// «Принимаю» клиент жмёт сам на публичной странице, тут — ручная отметка.
quotesRouter.patch(
  '/:id/decision',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const parsed = quoteDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }

    // Скоуп тот же, что у чтения КП: чужое заведение — 404, не 403.
    const manager = await prisma.manager.findUnique({ where: { id: req.managerId }, select: { venueId: true } });
    const quote = await prisma.quote.findUnique({
      where: { id },
      select: { id: true, manager: { select: { venueId: true } } },
    });

    if (!quote || (manager?.venueId != null && quote.manager.venueId !== manager.venueId)) {
      res.status(404).json({ error: 'КП не найдено' });
      return;
    }

    // Сырой SQL вместо prisma.quote.update — MySQL 1615 на этом хостинге
    // (см. rawDb.ts). Переотметка «принято» после отказа сбрасывает причину,
    // иначе в карточке осталось бы объяснение к уже неверному статусу.
    await rawSetQuoteDecision(
      id,
      parsed.data.status,
      parsed.data.status === 'DECLINED' ? parsed.data.declineReason : null,
    );

    const updated = await prisma.quote.findUnique({
      where: { id },
      include: { client: true, manager: { select: { name: true, email: true } } },
    });

    if (!updated) {
      res.status(404).json({ error: 'КП не найдено' });
      return;
    }

    res.json(toQuoteDetail(updated));
  }),
);

quotesRouter.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = quoteCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const { client, items, works, discount, prepayment, guarantee, delivery, dayWorks, total } = parsed.data;

    // Снепшот заведения на момент печати (venueName/.../venueAddress, см.
    // schema.prisma). MANAGER/CLIENT обязаны быть привязаны к заведению — для
    // них это реальные данные заведения. У ADMIN/SUPER_ADMIN venueId нет (см.
    // ARCHITECTURE.md — видят всё через служебную часть, не владеют своим
    // заведением), но печатать/сохранять КП им тоже иногда нужно — вместо
    // отказа подставляем DEFAULT_COMPANY (та же константа, что фронт уже
    // использует для отображения в этом случае, см. quoteDocumentData.ts).
    const manager = await prisma.manager.findUnique({ where: { id: req.managerId }, include: { venue: true } });

    // Повторное обращение того же человека не заводит нового клиента:
    // ищем по нормализованному телефону среди тех, у кого уже есть КП этого
    // заведения. Условие через quotes заодно держит скоуп — чужого клиента
    // другого заведения мы так не подхватим, и отдельный venueId у Customer
    // для этого не нужен. У ADMIN/SUPER_ADMIN заведения нет, для них ищем
    // просто по телефону.
    const venueId = manager?.venueId ?? null;
    const phoneKey = normalizePhoneKey(client.phone);
    const existingClient = phoneKey
      ? await prisma.customer.findFirst({
          where: {
            phoneKey,
            ...(venueId ? { quotes: { some: { manager: { venueId } } } } : {}),
          },
          orderBy: { id: 'desc' },
        })
      : null;

    let clientRecord;
    if (existingClient) {
      await rawRefreshCustomer(existingClient.id, {
        name: client.name,
        address: client.address ?? null,
        notes: client.notes ?? null,
      });
      clientRecord = existingClient;
    } else {
      // Два последовательных create вместо вложенного client: { create } —
      // Prisma не даёт смешивать raw managerId (unchecked-форма) с вложенной
      // записью в другое отношение в одном вызове.
      clientRecord = await prisma.customer.create({ data: { ...client, phoneKey } });
    }
    const quote = await prisma.quote.create({
      data: {
        managerId: req.managerId!,
        clientId: clientRecord.id,
        total,
        discount,
        prepayment,
        guarantee,
        delivery,
        dayWorks,
        items,
        works,
        venueName: manager?.venue?.name ?? DEFAULT_COMPANY.name,
        venueLogoUrl: manager?.venue?.logoUrl ?? null,
        venuePhone: manager?.venue?.phone ?? DEFAULT_COMPANY.phone,
        venueAddress: manager?.venue?.address ?? null,
        publicToken: newPublicToken(),
      },
    });

    res.status(201).json(toQuote(quote));
  }),
);
