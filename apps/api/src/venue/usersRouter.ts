import { Router } from 'express';
import { Prisma, type Role } from '@prisma/client';
import { venueUserCreateSchema, activeUpdateSchema, statusUpdateSchema, type AdminUser, type UserStatus } from '@zenair/shared';
import { prisma } from '../prisma';
import { rawUpdateManagerStatus } from '../rawDb';
import { asyncHandler } from '../asyncHandler';
import { requireAuth, requireRole } from '../auth/middleware';
import { hashPassword } from '../auth/password';

export const venueUsersRouter = Router();

function toStatus(record: { active: boolean; deletedAt: Date | null }): UserStatus {
  if (record.deletedAt) return 'DELETED';
  return record.active ? 'ACTIVE' : 'DISABLED';
}

function toAdminUser(record: {
  id: number;
  email: string;
  name: string | null;
  role: Role;
  venueId: number | null;
  active: boolean;
  deletedAt: Date | null;
}): AdminUser {
  return {
    id: record.id,
    email: record.email,
    name: record.name,
    role: record.role,
    venueId: record.venueId,
    active: record.active,
    status: toStatus(record),
  };
}

// Самообслуживание сотрудников своего заведения (см. ARCHITECTURE.md —
// Часть с управлением заведением). MANAGER управляет здесь только ролью
// CLIENT в своём venueId: свою роль MANAGER не трогает (слот один на
// заведение, см. admin/usersRouter.ts), ADMIN/SUPER_ADMIN сюда не относятся
// вовсе — ими управляет служебная часть (/admin/users).
venueUsersRouter.get(
  '/',
  requireAuth,
  requireRole('MANAGER'),
  asyncHandler(async (req, res) => {
    const venueId = req.manager!.venueId;
    if (venueId == null) {
      res.status(404).json({ error: 'Вы не привязаны к заведению' });
      return;
    }

    const users = await prisma.manager.findMany({ where: { venueId, role: 'CLIENT' }, orderBy: { email: 'asc' } });
    res.json(users.map(toAdminUser));
  }),
);

venueUsersRouter.post(
  '/',
  requireAuth,
  requireRole('MANAGER'),
  asyncHandler(async (req, res) => {
    const venueId = req.manager!.venueId;
    if (venueId == null) {
      res.status(404).json({ error: 'Вы не привязаны к заведению' });
      return;
    }

    const parsed = venueUserCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const { email, password, name } = parsed.data;

    try {
      const passwordHash = await hashPassword(password);
      const user = await prisma.manager.create({ data: { email, passwordHash, name, role: 'CLIENT', venueId } });
      res.status(201).json(toAdminUser(user));
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        res.status(409).json({ error: 'Этот email уже используется' });
        return;
      }
      throw err;
    }
  }),
);

venueUsersRouter.patch(
  '/:id/active',
  requireAuth,
  requireRole('MANAGER'),
  asyncHandler(async (req, res) => {
    const venueId = req.manager!.venueId;
    if (venueId == null) {
      res.status(404).json({ error: 'Вы не привязаны к заведению' });
      return;
    }

    const parsed = activeUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }

    const id = Number(req.params.id);
    const target = await prisma.manager.findUnique({ where: { id } });
    // Не раскрываем существование пользователя вне своего заведения/не-CLIENT — 404, не 403.
    if (!target || target.venueId !== venueId || target.role !== 'CLIENT') {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }

    const user = await prisma.manager.update({
      where: { id },
      data: parsed.data.active ? { active: true, deletedAt: null } : { active: false },
    });
    res.json(toAdminUser(user));
  }),
);

venueUsersRouter.patch(
  '/:id/status',
  requireAuth,
  requireRole('MANAGER'),
  asyncHandler(async (req, res) => {
    const venueId = req.manager!.venueId;
    if (venueId == null) {
      res.status(404).json({ error: 'Вы не привязаны к заведению' });
      return;
    }

    const parsed = statusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }

    const id = Number(req.params.id);
    const target = await prisma.manager.findUnique({ where: { id } });
    // Не раскрываем существование пользователя вне своего заведения/не-CLIENT — 404, не 403.
    if (!target || target.venueId !== venueId || target.role !== 'CLIENT') {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }

    const data: { active: boolean; deletedAt: Date | null } =
      parsed.data.status === 'DELETED'
        ? { active: false, deletedAt: new Date() }
        : { active: parsed.data.status === 'ACTIVE', deletedAt: null };

    await rawUpdateManagerStatus(id, data);
    const user = await prisma.manager.findUniqueOrThrow({ where: { id } });
    res.json(toAdminUser(user));
  }),
);
