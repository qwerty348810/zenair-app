import type { RequestHandler } from 'express';
import type { Manager, Role } from '@prisma/client';
import { ROLE_RANK } from '@zenair/shared';
import { verifyAccessToken } from './jwt';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';

declare module 'express-serve-static-core' {
  interface Request {
    managerId?: number;
    // Заполняется requireRole (уже сходил в БД за ролью) — переиспользуем в
    // хендлерах ПУ вместо повторного findUnique (см. admin/usersRouter.ts).
    manager?: Manager;
  }
}

/** Требует заголовок `Authorization: Bearer <accessToken>`, кладёт id менеджера в req.managerId. */
export const requireAuth: RequestHandler = (req, res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;

  const managerId = token ? verifyAccessToken(token) : null;
  if (!managerId) {
    res.status(401).json({ error: 'Требуется авторизация' });
    return;
  }

  req.managerId = managerId;
  next();
};

/**
 * Требует, чтобы у менеджера (уже прошедшего requireAuth) роль была не ниже
 * minRole по иерархии. Ставить после requireAuth — читает req.managerId.
 */
export function requireRole(minRole: Role): RequestHandler {
  return asyncHandler(async (req, res, next) => {
    const manager = await prisma.manager.findUnique({ where: { id: req.managerId } });
    if (!manager || !manager.active || ROLE_RANK[manager.role] < ROLE_RANK[minRole]) {
      res.status(403).json({ error: 'Недостаточно прав' });
      return;
    }
    req.manager = manager;
    next();
  });
}
