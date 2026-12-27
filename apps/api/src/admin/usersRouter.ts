import { Router } from 'express';
import { Prisma, type Role } from '@prisma/client';
import {
  adminUserCreateSchema,
  roleUpdateSchema,
  activeUpdateSchema,
  statusUpdateSchema,
  type AdminUser,
  type UserStatus,
} from '@zenair/shared';
import { prisma } from '../prisma';
import { rawUpdateManagerStatus } from '../rawDb';
import { asyncHandler } from '../asyncHandler';
import { requireAuth, requireRole } from '../auth/middleware';
import { hashPassword } from '../auth/password';
import { logAudit, diffFields } from '../audit/log';

export const usersRouter = Router();

function isAdminRole(role: Role): boolean {
  return role === 'ADMIN' || role === 'SUPER_ADMIN';
}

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

usersRouter.get(
  '/',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const { venueId } = req.query;
    const users = await prisma.manager.findMany({
      where: typeof venueId === 'string' ? { venueId: Number(venueId) } : {},
      orderBy: { email: 'asc' },
    });
    res.json(users.map(toAdminUser));
  }),
);

usersRouter.post(
  '/',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const parsed = adminUserCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const { email, password, name, role, venueId } = parsed.data;

    // Единственное отличие ADMIN от SUPER_ADMIN (см. таблицу ролей в PLAN.md):
    // не может создавать/удалять других ADMIN — распространяем на назначение
    // роли ADMIN/SUPER_ADMIN при создании тоже.
    if (isAdminRole(role) && req.manager!.role !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Только супер-админ может назначать роль администратора' });
      return;
    }

    if (venueId !== undefined) {
      const venue = await prisma.venue.findUnique({ where: { id: venueId } });
      if (!venue) {
        res.status(400).json({ error: 'Заведение не найдено' });
        return;
      }
    }

    // Один MANAGER на заведение — подтверждено 2026-08-03 (см. PLAN.md).
    if (role === 'MANAGER' && venueId !== undefined) {
      const existingManager = await prisma.manager.findFirst({ where: { venueId, role: 'MANAGER' } });
      if (existingManager) {
        res.status(409).json({ error: 'В этом заведении уже есть менеджер' });
        return;
      }
    }

    try {
      const passwordHash = await hashPassword(password);
      const user = await prisma.manager.create({ data: { email, passwordHash, name, role, venueId } });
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

usersRouter.patch(
  '/:id/role',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const parsed = roleUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const id = Number(req.params.id);

    if (id === req.manager!.id) {
      res.status(403).json({ error: 'Нельзя менять свою роль' });
      return;
    }

    const target = await prisma.manager.findUnique({ where: { id } });
    if (!target) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }

    const { role } = parsed.data;
    // ADMIN не может ни назначить роль администратора, ни менять роль
    // существующего ADMIN/SUPER_ADMIN — только SUPER_ADMIN.
    if ((isAdminRole(role) || isAdminRole(target.role)) && req.manager!.role !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Только супер-админ может управлять ролью администратора' });
      return;
    }

    const user = await prisma.manager.update({ where: { id }, data: { role } });
    void logAudit({
      actorId: req.managerId!,
      action: 'manager.role.update',
      targetType: 'Manager',
      targetId: id,
      venueId: target.venueId,
      changes: diffFields(target, user, ['role']),
    });
    res.json(toAdminUser(user));
  }),
);

usersRouter.patch(
  '/:id/active',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const parsed = activeUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const id = Number(req.params.id);

    if (id === req.manager!.id) {
      res.status(403).json({ error: 'Нельзя отключить самого себя' });
      return;
    }

    const target = await prisma.manager.findUnique({ where: { id } });
    if (!target) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }
    if (isAdminRole(target.role) && req.manager!.role !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Только супер-админ может управлять администратором' });
      return;
    }

    // Включение через этот (бинарный) роут однозначно значит «не удалён» —
    // держим инвариант deletedAt!=null ⇒ active=false (см. schema.prisma),
    // иначе пользователь мог бы остаться помеченным «Удалён» в /status, но
    // при этом реально активным и проходящим requireRole.
    const user = await prisma.manager.update({
      where: { id },
      data: parsed.data.active ? { active: true, deletedAt: null } : { active: false },
    });
    void logAudit({
      actorId: req.managerId!,
      action: 'manager.active.update',
      targetType: 'Manager',
      targetId: id,
      venueId: target.venueId,
      changes: diffFields(target, user, ['active']),
    });
    res.json(toAdminUser(user));
  }),
);

usersRouter.patch(
  '/:id/status',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const parsed = statusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const id = Number(req.params.id);

    if (id === req.manager!.id) {
      res.status(403).json({ error: 'Нельзя изменить статус самого себя' });
      return;
    }

    const target = await prisma.manager.findUnique({ where: { id } });
    if (!target) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }
    if (isAdminRole(target.role) && req.manager!.role !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Только супер-админ может управлять администратором' });
      return;
    }

    const data: { active: boolean; deletedAt: Date | null } =
      parsed.data.status === 'DELETED'
        ? { active: false, deletedAt: new Date() }
        : { active: parsed.data.status === 'ACTIVE', deletedAt: null };

    await rawUpdateManagerStatus(id, data);
    const user = await prisma.manager.findUniqueOrThrow({ where: { id } });
    void logAudit({
      actorId: req.managerId!,
      action: 'manager.status.update',
      targetType: 'Manager',
      targetId: id,
      venueId: target.venueId,
      changes: diffFields({ status: toStatus(target) }, { status: toStatus(user) }, ['status']),
    });
    res.json(toAdminUser(user));
  }),
);
