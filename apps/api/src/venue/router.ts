import { Router } from 'express';
import { venueUpdateSchema, type Venue } from '@zenair/shared';
import { prisma } from '../prisma';
import { rawUpdateVenue } from '../rawDb';
import { asyncHandler } from '../asyncHandler';
import { requireAuth, requireRole } from '../auth/middleware';
import { venueUsersRouter } from './usersRouter';
import { logAudit, diffFields } from '../audit/log';

export const venueRouter = Router();

venueRouter.use('/users', venueUsersRouter);

function toVenue(record: {
  id: number;
  name: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  phone: string;
  address: string | null;
}): Venue {
  return {
    id: record.id,
    name: record.name,
    logoUrl: record.logoUrl,
    bannerUrl: record.bannerUrl,
    phone: record.phone,
    address: record.address,
  };
}

// Самообслуживание «моего» заведения — Часть с управлением заведением
// (см. ARCHITECTURE.md). В отличие от /admin/venues/:id (кросс-заведенческий,
// ADMIN+), здесь id заведения не берётся из URL, а всегда req.manager.venueId —
// поэтому отдельная проверка владения не нужна, доступ ограничен уже тем,
// какое заведение чьё.
venueRouter.get(
  '/',
  requireAuth,
  requireRole('MANAGER'),
  asyncHandler(async (req, res) => {
    const venueId = req.manager!.venueId;
    if (venueId == null) {
      res.status(404).json({ error: 'Вы не привязаны к заведению' });
      return;
    }

    const venue = await prisma.venue.findUnique({ where: { id: venueId } });
    if (!venue) {
      res.status(404).json({ error: 'Заведение не найдено' });
      return;
    }

    res.json(toVenue(venue));
  }),
);

venueRouter.patch(
  '/',
  requireAuth,
  requireRole('MANAGER'),
  asyncHandler(async (req, res) => {
    const venueId = req.manager!.venueId;
    if (venueId == null) {
      res.status(404).json({ error: 'Вы не привязаны к заведению' });
      return;
    }

    const parsed = venueUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }

    // "До" — специально до update, не из GET выше (тут отдельный запрос):
    // нужен снимок сразу перед изменением, не может использовать кэш/более
    // раннее чтение в этом же запросе.
    const existing = await prisma.venue.findUnique({ where: { id: venueId } });
    await rawUpdateVenue(venueId, parsed.data);
    const venue = await prisma.venue.findUniqueOrThrow({ where: { id: venueId } });
    if (existing) {
      void logAudit({
        actorId: req.managerId!,
        action: 'venue.update',
        targetType: 'Venue',
        targetId: venueId,
        venueId,
        changes: diffFields(existing, venue, ['name', 'phone', 'address', 'logoUrl', 'bannerUrl']),
      });
    }
    res.json(toVenue(venue));
  }),
);
