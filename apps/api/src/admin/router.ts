import { Router } from 'express';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth, requireRole } from '../auth/middleware';
import { syncProductsFromWooCommerce } from '../products/sync';
import { venuesRouter } from './venuesRouter';
import { usersRouter } from './usersRouter';
import { adminInstallationWorksRouter } from './installationWorksRouter';
import { adminProductsRouter } from './productsRouter';

export const adminRouter = Router();

// По таблице ролей (см. PLAN.md, Этап 11): единственное отличие ADMIN от
// SUPER_ADMIN — не может создавать/удалять других ADMIN. Синк и удаление КП
// в этот список исключений не входят, поэтому доступны обоим.
adminRouter.use('/venues', venuesRouter);
adminRouter.use('/users', usersRouter);
adminRouter.use('/installation-works', adminInstallationWorksRouter);
adminRouter.use('/products', adminProductsRouter);

adminRouter.post(
  '/sync-products',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    const result = await syncProductsFromWooCommerce();
    res.json(result);
  }),
);

// Ручная чистка тестовых КП без прямого доступа к БД (см. PROGRESS.md, Этап 7)
// — каждая печать в приложении заводит новую строку Customer (без дедупликации,
// см. Этап 6), удалять нужно и Quote, и его Customer. Порядок важен: FK
// Quote.clientId → Customer.id без onDelete: Cascade в schema.prisma, поэтому
// сначала Quote, потом Customer. Каждый Customer принадлежит ровно одному Quote
// (дедупликации нет), поэтому удалять его вместе с Quote всегда безопасно.
adminRouter.delete(
  '/quotes/:id',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const quote = await prisma.quote.findUnique({ where: { id } });
    if (!quote) {
      res.status(404).json({ error: 'КП не найдено' });
      return;
    }

    await prisma.quote.delete({ where: { id } });
    await prisma.customer.delete({ where: { id: quote.clientId } });

    res.status(204).end();
  }),
);
