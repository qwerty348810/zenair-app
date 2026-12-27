import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { installationWorkCreateSchema, installationWorkUpdateSchema, type InstallationWork } from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth, requireRole } from '../auth/middleware';
import { logAudit, diffFields } from '../audit/log';

export const adminInstallationWorksRouter = Router();

function toInstallationWork(record: {
  id: number;
  code: string;
  title: string;
  defaultPrice: number;
  isBase: boolean;
  sortOrder: number;
}): InstallationWork {
  return {
    id: record.id,
    code: record.code,
    title: record.title,
    defaultPrice: record.defaultPrice,
    isBase: record.isBase,
    sortOrder: record.sortOrder,
  };
}

adminInstallationWorksRouter.post(
  '/',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const parsed = installationWorkCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }

    try {
      // isBase не из тела запроса — новая работа через ПУ никогда не базовая
      // (см. комментарий у installationWorkCreateSchema в packages/shared).
      const work = await prisma.installationWork.create({ data: { ...parsed.data, isBase: false } });
      res.status(201).json(toInstallationWork(work));
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        res.status(409).json({ error: 'Работа с таким кодом уже существует' });
        return;
      }
      throw err;
    }
  }),
);

adminInstallationWorksRouter.patch(
  '/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const parsed = installationWorkUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }

    const id = Number(req.params.id);
    const existing = await prisma.installationWork.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Работа не найдена' });
      return;
    }

    const work = await prisma.installationWork.update({ where: { id }, data: parsed.data });
    // venueId: null — справочник кросс-заведенческий (см. ARCHITECTURE.md),
    // не принадлежит конкретному заведению, поэтому не попадёт в его вкладку логов.
    void logAudit({
      actorId: req.managerId!,
      action: 'installation_work.update',
      targetType: 'InstallationWork',
      targetId: id,
      venueId: null,
      changes: diffFields(existing, work, ['title', 'defaultPrice', 'sortOrder']),
    });
    res.json(toInstallationWork(work));
  }),
);

adminInstallationWorksRouter.delete(
  '/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await prisma.installationWork.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Работа не найдена' });
      return;
    }

    // Ровно одна строка isBase: true — инвариант, на котором держится расчёт
    // "Монтаж оборудования" на фронте (см. quoteWorks.ts). Удалять нельзя.
    if (existing.isBase) {
      res.status(400).json({ error: 'Нельзя удалить базовую работу «Монтаж оборудования»' });
      return;
    }

    await prisma.installationWork.delete({ where: { id } });
    res.status(204).end();
  }),
);
