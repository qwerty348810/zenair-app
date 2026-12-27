import { Router } from 'express';
import { Prisma, type JobStatus as PrismaJobStatus } from '@prisma/client';
import {
  jobCreateSchema,
  jobStatusUpdateSchema,
  jobUpdateSchema,
  JOB_STATUS_TRANSITIONS,
  ROLE_RANK,
  type JobListItem,
  type JobDetail,
  type InstallerOption,
} from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth, requireRole } from '../auth/middleware';
import { sendPushToManagers } from '../push/send';

export const jobsRouter = Router();

// Для текста push-уведомления о смене статуса (см. PATCH /:id/status ниже).
// Не переиспользует фронтовые STATUS_LABELS (apps/terminal/apps/installer,
// про UI-бейджи) — это отдельная, более многословная формулировка под
// текст уведомления, не про бейдж на карточке.
const STATUS_PUSH_LABELS: Record<PrismaJobStatus, string> = {
  ASSIGNED: 'назначена',
  EN_ROUTE: 'монтажник выехал',
  ON_SITE: 'монтажник на месте',
  DONE: 'завершена',
  CANCELLED: 'отменена',
};

// include: { quote: { include: { client: true } }, installer: true } —
// installer нужен только диспетчерской доске apps/terminal (не
// apps/installer, где это всегда сам вошедший), но одна схема на обоих
// потребителей проще, чем две почти одинаковые (см. jobListItemSchema).
function toJobListItem(record: {
  id: number;
  status: PrismaJobStatus;
  scheduledAt: Date | null;
  createdAt: Date;
  quote: { client: { name: string; phone: string; address: string | null } };
  installer: { name: string | null; email: string };
}): JobListItem {
  return {
    id: record.id,
    status: record.status,
    scheduledAt: record.scheduledAt ? record.scheduledAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    clientName: record.quote.client.name,
    clientPhone: record.quote.client.phone,
    clientAddress: record.quote.client.address,
    installerName: record.installer.name,
    installerEmail: record.installer.email,
  };
}

const jobListItemInclude = { quote: { include: { client: true } }, installer: true } as const;

// Полный снепшот одной Job — для всплывающего окна с деталями (клик по
// карточке в apps/terminal/apps/installer). items/works/total берутся из
// связанного Quote, не дублируются (см. jobDetailSchema в @zenair/shared).
function toJobDetail(record: {
  id: number;
  status: PrismaJobStatus;
  scheduledAt: Date | null;
  notes: string | null;
  photoUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
  quote: {
    items: Prisma.JsonValue;
    works: Prisma.JsonValue;
    total: number;
    client: { name: string; phone: string; address: string | null };
  };
  installer: { name: string | null; email: string };
}): JobDetail {
  return {
    id: record.id,
    status: record.status,
    scheduledAt: record.scheduledAt ? record.scheduledAt.toISOString() : null,
    notes: record.notes,
    photoUrl: record.photoUrl,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    client: record.quote.client,
    installer: record.installer,
    // Json-колонки Quote — уже провалидированы Zod'ом при POST /quotes, на
    // чтение просто приводим тип (тот же приём, что в quotes/router.ts).
    items: record.quote.items as JobDetail['items'],
    works: record.quote.works as JobDetail['works'],
    total: record.quote.total,
  };
}

// Монтажники своего заведения — для выбора в «Создать заявку на монтаж» на
// КП (apps/web). Тот же venue-scoped guard, что и POST ниже.
jobsRouter.get(
  '/installers',
  requireAuth,
  requireRole('MANAGER'),
  asyncHandler(async (req, res) => {
    const venueId = req.manager!.venueId;
    if (venueId == null) {
      res.status(404).json({ error: 'Вы не привязаны к заведению' });
      return;
    }

    const installers = await prisma.manager.findMany({
      where: { venueId, role: 'INSTALLER', active: true },
      orderBy: { email: 'asc' },
    });
    const result: InstallerOption[] = installers.map((m) => ({ id: m.id, name: m.name, email: m.email }));
    res.json(result);
  }),
);

// Создание — менеджер уже на напечатанном КП, монтажник выбирается сразу
// (см. ARCHITECTURE.md — «Модель Job», решено не заводить статус
// «неназначено»). quoteId/installerId скоупятся текущим venueId менеджера,
// а не берутся на веру из тела запроса.
jobsRouter.post(
  '/',
  requireAuth,
  requireRole('MANAGER'),
  asyncHandler(async (req, res) => {
    const venueId = req.manager!.venueId;
    if (venueId == null) {
      res.status(404).json({ error: 'Вы не привязаны к заведению' });
      return;
    }

    const parsed = jobCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const { quoteId, installerId, scheduledAt, notes } = parsed.data;

    const quote = await prisma.quote.findUnique({
      where: { id: quoteId },
      include: { client: true, manager: { select: { venueId: true } } },
    });
    // Не раскрываем существование чужого КП — 404, не 403 (тот же приём, что в quotes/router.ts).
    if (!quote || quote.manager.venueId !== venueId) {
      res.status(404).json({ error: 'КП не найдено' });
      return;
    }

    // Адрес обязателен только здесь, не в схеме Customer целиком (решено в
    // ARCHITECTURE.md) — иначе некуда ехать монтажнику.
    if (!quote.client.address) {
      res.status(400).json({ error: 'У заказчика не указан адрес — добавьте его перед созданием заявки на монтаж' });
      return;
    }

    const installer = await prisma.manager.findUnique({ where: { id: installerId } });
    if (!installer || installer.venueId !== venueId || installer.role !== 'INSTALLER' || !installer.active) {
      res.status(400).json({ error: 'Выберите монтажника из списка' });
      return;
    }

    try {
      const job = await prisma.job.create({
        data: {
          venueId,
          quoteId,
          installerId,
          scheduledAt: scheduledAt ? new Date(scheduledAt) : undefined,
          notes,
        },
        include: jobListItemInclude,
      });

      // Push — не ждём (сеть до push-сервисов браузеров может быть
      // медленной/недоступной, это не должно задерживать ответ менеджеру,
      // тем более ронять создание Job). Два разных url — монтажник и
      // диспетчер открывают разные приложения по клику на уведомление.
      const notifiedClient = quote.client.address ? `${quote.client.name}, ${quote.client.address}` : quote.client.name;
      void sendPushToManagers([installerId], {
        title: 'Новая заявка на монтаж',
        body: notifiedClient,
        url: '/installer',
      }).catch(() => {});
      void prisma.manager
        .findMany({ where: { venueId, role: 'MANAGER', active: true }, select: { id: true } })
        .then((dispatchers) =>
          sendPushToManagers(
            dispatchers.map((m) => m.id),
            { title: 'Новая заявка на монтаж', body: notifiedClient, url: '/terminal' },
          ),
        )
        .catch(() => {});

      res.status(201).json(toJobListItem(job));
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        res.status(409).json({ error: 'Заявка на монтаж для этого КП уже создана' });
        return;
      }
      throw err;
    }
  }),
);

// Список Job — двум разным потребителям одним роутом:
// - INSTALLER (apps/installer) — только свои назначенные Job;
// - MANAGER+ (apps/terminal, диспетчерская доска) — все Job своего
//   заведения, ADMIN/SUPER_ADMIN без venueId — вообще все (тот же приём,
//   что в quotes/router.ts).
// requireRole('CLIENT') — минимальный ранг, нужен лишь чтобы req.manager
// заполнился (см. auth/middleware.ts); ветвление ниже по факту роли, т.к.
// INSTALLER не «выше» CLIENT по иерархии, а отдельная функция.
jobsRouter.get(
  '/',
  requireAuth,
  requireRole('CLIENT'),
  asyncHandler(async (req, res) => {
    const manager = req.manager!;
    const orderBy = { createdAt: 'desc' as const };

    let jobs;
    if (manager.role === 'INSTALLER') {
      jobs = await prisma.job.findMany({ where: { installerId: req.managerId }, include: jobListItemInclude, orderBy });
    } else if (ROLE_RANK[manager.role] >= ROLE_RANK.MANAGER) {
      jobs = await prisma.job.findMany({
        where: manager.venueId != null ? { venueId: manager.venueId } : {},
        include: jobListItemInclude,
        orderBy,
      });
    } else {
      res.status(403).json({ error: 'Недостаточно прав' });
      return;
    }

    res.json(jobs.map(toJobListItem));
  }),
);

// Детали одной Job — тот же скоуп, что и у PATCH .../status ниже (свою Job
// видит назначенный INSTALLER, MANAGER+ — в своём заведении), а не у списка
// целиком: id из URL контролирует клиент, поэтому несовпадение скоупа
// отвечает 404, а не 403 (не раскрываем существование чужой Job, тот же
// приём, что в quotes/router.ts).
jobsRouter.get(
  '/:id',
  requireAuth,
  requireRole('CLIENT'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const job = await prisma.job.findUnique({ where: { id }, include: jobListItemInclude });
    if (!job) {
      res.status(404).json({ error: 'Заявка не найдена' });
      return;
    }

    const manager = req.manager!;
    const isOwnInstaller = manager.role === 'INSTALLER' && job.installerId === manager.id;
    const isVenueManager =
      ROLE_RANK[manager.role] >= ROLE_RANK.MANAGER && (manager.venueId == null || manager.venueId === job.venueId);
    if (!isOwnInstaller && !isVenueManager) {
      res.status(404).json({ error: 'Заявка не найдена' });
      return;
    }

    res.json(toJobDetail(job));
  }),
);

// Правка заметки/запланированного времени — только MANAGER+ (requireRole
// уже отсекает INSTALLER по рангу, отдельной проверки isOwnInstaller тут
// нет: монтажник не редактирует, только исполняет). Венью-скоуп — как и
// у остальных Job-роутов, 404 при несовпадении, не 403.
jobsRouter.patch(
  '/:id',
  requireAuth,
  requireRole('MANAGER'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const job = await prisma.job.findUnique({ where: { id } });
    if (!job) {
      res.status(404).json({ error: 'Заявка не найдена' });
      return;
    }

    const manager = req.manager!;
    if (manager.venueId != null && manager.venueId !== job.venueId) {
      res.status(404).json({ error: 'Заявка не найдена' });
      return;
    }

    const parsed = jobUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }

    const updated = await prisma.job.update({
      where: { id },
      data: {
        notes: parsed.data.notes,
        scheduledAt: parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null,
      },
      include: jobListItemInclude,
    });
    res.json(toJobDetail(updated));
  }),
);

// Смена статуса — сам монтажник по своей Job, либо MANAGER+ своего
// заведения (ADMIN/SUPER_ADMIN без venueId — любой). Переходы — только по
// конечному автомату JOB_STATUS_TRANSITIONS, не любой статус в любой момент.
jobsRouter.patch(
  '/:id/status',
  requireAuth,
  requireRole('CLIENT'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const job = await prisma.job.findUnique({ where: { id } });
    if (!job) {
      res.status(404).json({ error: 'Заявка не найдена' });
      return;
    }

    const manager = req.manager!;
    const isOwnInstaller = manager.role === 'INSTALLER' && job.installerId === manager.id;
    const isVenueManager =
      ROLE_RANK[manager.role] >= ROLE_RANK.MANAGER && (manager.venueId == null || manager.venueId === job.venueId);
    if (!isOwnInstaller && !isVenueManager) {
      res.status(404).json({ error: 'Заявка не найдена' });
      return;
    }

    const parsed = jobStatusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }

    if (!JOB_STATUS_TRANSITIONS[job.status].includes(parsed.data.status)) {
      res.status(400).json({ error: 'Недопустимый переход статуса' });
      return;
    }

    const updated = await prisma.job.update({
      where: { id },
      // photoUrl — необязательное фото подтверждения (см. jobStatusUpdateSchema);
      // undefined в data означает "не менять", а не "стереть" (в отличие от
      // notes/scheduledAt в PATCH /:id, где форма всегда шлёт оба поля целиком).
      data: { status: parsed.data.status, photoUrl: parsed.data.photoUrl },
      include: jobListItemInclude,
    });

    // Push — не дожидаемся (см. POST '/' выше, тот же приём). Уведомляем
    // «другую сторону» смены: если статус поменял монтажник — диспетчеров
    // заведения; если менеджер (чаще всего — отмена) — самого монтажника.
    const notifiedClient = updated.quote.client.address
      ? `${updated.quote.client.name}, ${updated.quote.client.address}`
      : updated.quote.client.name;
    const title = `Заявка ${STATUS_PUSH_LABELS[updated.status]}`;
    if (isOwnInstaller) {
      void prisma.manager
        .findMany({ where: { venueId: updated.venueId, role: 'MANAGER', active: true }, select: { id: true } })
        .then((dispatchers) =>
          sendPushToManagers(
            dispatchers.map((m) => m.id),
            { title, body: notifiedClient, url: '/terminal' },
          ),
        )
        .catch(() => {});
    } else {
      void sendPushToManagers([updated.installerId], { title, body: notifiedClient, url: '/installer' }).catch(() => {});
    }

    res.json(toJobListItem(updated));
  }),
);
