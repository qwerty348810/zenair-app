import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { ROLE_RANK, type AuditLogEntry } from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth, requireRole } from '../auth/middleware';

export const auditLogsRouter = Router();

const LIST_LIMIT = 100;

function toAuditLogEntry(record: {
  id: number;
  action: string;
  targetType: string;
  targetId: number;
  venueId: number | null;
  changes: Prisma.JsonValue;
  createdAt: Date;
  actor: { name: string | null; email: string };
}): AuditLogEntry {
  return {
    id: record.id,
    actorName: record.actor.name,
    actorEmail: record.actor.email,
    action: record.action,
    targetType: record.targetType,
    targetId: record.targetId,
    venueId: record.venueId,
    changes: record.changes as AuditLogEntry['changes'],
    createdAt: record.createdAt.toISOString(),
  };
}

// Одна ручка на обе аудитории (тот же приём, что у GET /api/analytics):
// MANAGER — принудительно своё заведение, ADMIN+ — все действия по
// умолчанию либо конкретное заведение через ?venueId= (дриллдаун).
auditLogsRouter.get(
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

    const logs = await prisma.auditLog.findMany({
      where: venueId != null ? { venueId } : {},
      include: { actor: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: LIST_LIMIT,
    });
    res.json(logs.map(toAuditLogEntry));
  }),
);

// Очистка — только SUPER_ADMIN (см. запрос пользователя), без фильтра по
// заведению: это разбор инцидента на уровне всей системы, не операция,
// которую нужно делать выборочно по заведениям.
auditLogsRouter.delete(
  '/',
  requireAuth,
  requireRole('SUPER_ADMIN'),
  asyncHandler(async (_req, res) => {
    await prisma.auditLog.deleteMany({});
    res.status(204).send();
  }),
);
