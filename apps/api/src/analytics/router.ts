import { Router } from 'express';
import { jobStatusSchema, ROLE_RANK, type AnalyticsResponse, type AnalyticsTopEntry, type JobStatus } from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth, requireRole } from '../auth/middleware';

export const analyticsRouter = Router();

const PERIOD_DAYS = 30;
const TOP_LIMIT = 5;

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

interface QuoteItem {
  name: string;
  price: number;
  qty: number;
}

// venueId === undefined — все заведения (общая аналитика ADMIN+ без
// ?venueId=); конкретное число — скоуп на одно заведение (MANAGER своё,
// либо ADMIN+ с ?venueId= — совпадает с несуществующим id просто вернёт
// нули, отдельной проверки существования не делаем, это не раскрывает
// ничего чувствительного).
async function computeAnalytics(venueId: number | undefined): Promise<AnalyticsResponse> {
  const now = new Date();
  const from = new Date(now.getTime() - PERIOD_DAYS * 24 * 60 * 60 * 1000);

  const quoteWhere = venueId != null ? { manager: { venueId } } : {};
  const jobWhere = venueId != null ? { venueId } : {};

  // items — Json-колонка, уже провалидирована Zod'ом при POST /quotes (тот
  // же приём, что в quotes/router.ts) — на чтение просто приводим тип.
  const quotes = await prisma.quote.findMany({
    where: { ...quoteWhere, createdAt: { gte: from } },
    select: {
      id: true,
      managerId: true,
      total: true,
      createdAt: true,
      items: true,
      manager: { select: { name: true, email: true, venueId: true, venue: { select: { id: true, name: true } } } },
    },
  });

  const jobs = await prisma.job.findMany({
    where: { ...jobWhere, createdAt: { gte: from } },
    select: { status: true, installerId: true, installer: { select: { name: true, email: true } } },
  });

  // Просроченные — не ограничены окном 30 дней: это состояние "прямо
  // сейчас", а не исторический тренд (заявка могла быть создана раньше окна
  // и всё ещё висеть без монтажа).
  const overdueCount = await prisma.job.count({
    where: { ...jobWhere, status: { notIn: ['DONE', 'CANCELLED'] }, scheduledAt: { lt: now } },
  });

  const quoteCount = quotes.length;
  const quoteTotal = quotes.reduce((sum, q) => sum + q.total, 0);
  const averageCheck = quoteCount > 0 ? quoteTotal / quoteCount : 0;

  // Бакеты — последние PERIOD_DAYS календарных дней, включая сегодня (не от
  // `from`: тот сдвинут ровно на 30×24ч и без выравнивания по границе суток
  // не включал бы сегодняшний день целиком).
  const dailyMap = new Map<string, { quoteCount: number; quoteTotal: number }>();
  for (let i = PERIOD_DAYS - 1; i >= 0; i--) {
    dailyMap.set(dayKey(new Date(now.getTime() - i * 24 * 60 * 60 * 1000)), { quoteCount: 0, quoteTotal: 0 });
  }
  for (const q of quotes) {
    const bucket = dailyMap.get(dayKey(q.createdAt));
    if (bucket) {
      bucket.quoteCount += 1;
      bucket.quoteTotal += q.total;
    }
  }
  const daily = [...dailyMap.entries()]
    .map(([date, v]) => ({ date, ...v }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const byStatus = Object.fromEntries(jobStatusSchema.options.map((s) => [s, 0])) as Record<JobStatus, number>;
  for (const j of jobs) byStatus[j.status] += 1;
  const jobCount = jobs.length;
  const cancelledRate = jobCount > 0 ? (byStatus.CANCELLED / jobCount) * 100 : 0;

  // Конверсия — количество КП и количество созданных заявок на монтаж за то
  // же окно, не строгая связка по quoteId (заявка могла быть создана на КП
  // из прошлого окна) — приближение, достаточное для тренда, не для аудита.
  const conversionRate = quoteCount > 0 ? (jobCount / quoteCount) * 100 : 0;

  const managerAgg = new Map<number, AnalyticsTopEntry>();
  for (const q of quotes) {
    const entry = managerAgg.get(q.managerId) ?? { label: q.manager.name || q.manager.email, count: 0, total: 0 };
    entry.count += 1;
    entry.total = (entry.total ?? 0) + q.total;
    managerAgg.set(q.managerId, entry);
  }
  const topManagers = [...managerAgg.values()].sort((a, b) => (b.total ?? 0) - (a.total ?? 0)).slice(0, TOP_LIMIT);

  const installerAgg = new Map<number, AnalyticsTopEntry>();
  for (const j of jobs) {
    if (j.status !== 'DONE') continue;
    const entry = installerAgg.get(j.installerId) ?? { label: j.installer.name || j.installer.email, count: 0 };
    entry.count += 1;
    installerAgg.set(j.installerId, entry);
  }
  const topInstallers = [...installerAgg.values()].sort((a, b) => b.count - a.count).slice(0, TOP_LIMIT);

  const productAgg = new Map<string, AnalyticsTopEntry>();
  for (const q of quotes) {
    for (const item of q.items as unknown as QuoteItem[]) {
      const entry = productAgg.get(item.name) ?? { label: item.name, count: 0, total: 0 };
      entry.count += item.qty;
      entry.total = (entry.total ?? 0) + item.price * item.qty;
      productAgg.set(item.name, entry);
    }
  }
  const topProducts = [...productAgg.values()].sort((a, b) => b.count - a.count).slice(0, TOP_LIMIT);

  let topVenues: AnalyticsTopEntry[] = [];
  if (venueId == null) {
    const venueAgg = new Map<number, AnalyticsTopEntry>();
    for (const q of quotes) {
      if (q.manager.venueId == null || !q.manager.venue) continue;
      const entry = venueAgg.get(q.manager.venueId) ?? { label: q.manager.venue.name, count: 0, total: 0 };
      entry.count += 1;
      entry.total = (entry.total ?? 0) + q.total;
      venueAgg.set(q.manager.venueId, entry);
    }
    topVenues = [...venueAgg.values()].sort((a, b) => (b.total ?? 0) - (a.total ?? 0)).slice(0, TOP_LIMIT);
  }

  return {
    periodDays: PERIOD_DAYS,
    quotes: { count: quoteCount, total: quoteTotal, averageCheck, daily },
    jobs: { byStatus, overdueCount, cancelledRate },
    conversion: { quoteCount, jobCount, rate: conversionRate },
    topManagers,
    topInstallers,
    topProducts,
    topVenues,
  };
}

// Одна ручка на обе аудитории (см. схему в @zenair/shared): MANAGER всегда
// получает своё заведение (venueId из сессии, без права выбора), ADMIN+ —
// общую аналитику по умолчанию, либо конкретное заведение через ?venueId=
// (дриллдаун из общего списка). requireRole('MANAGER') отсекает
// CLIENT/INSTALLER по рангу — аналитика не про их роль.
analyticsRouter.get(
  '/',
  requireAuth,
  requireRole('MANAGER'),
  asyncHandler(async (req, res) => {
    const manager = req.manager!;
    let venueId: number | undefined;

    if (ROLE_RANK[manager.role] >= ROLE_RANK.ADMIN) {
      if (typeof req.query.venueId === 'string') {
        const parsed = Number(req.query.venueId);
        if (!Number.isInteger(parsed)) {
          res.status(400).json({ error: 'Некорректный venueId' });
          return;
        }
        venueId = parsed;
      }
    } else {
      if (manager.venueId == null) {
        res.status(404).json({ error: 'Вы не привязаны к заведению' });
        return;
      }
      venueId = manager.venueId;
    }

    res.json(await computeAnalytics(venueId));
  }),
);
