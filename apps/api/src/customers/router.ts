import { Router } from 'express';
import type { CustomerCard } from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth } from '../auth/middleware';

/**
 * Карточка клиента: человек и вся его история КП в этом заведении. Клиенты
 * склеиваются по нормализованному телефону при создании КП (см.
 * quotes/router.ts), поэтому повторные обращения собираются в одну запись.
 */
export const customersRouter = Router();

customersRouter.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(404).json({ error: 'Клиент не найден' });
      return;
    }

    const manager = await prisma.manager.findUnique({ where: { id: req.managerId }, select: { venueId: true } });
    const venueId = manager?.venueId ?? null;

    const customer = await prisma.customer.findUnique({
      where: { id },
      include: {
        // Тот же скоуп, что у истории КП: сотрудник видит документы своего
        // заведения. Фильтр стоит прямо на связи — если у клиента есть КП и
        // в другом заведении, они просто не попадут в выдачу.
        quotes: {
          where: venueId ? { manager: { venueId } } : {},
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            total: true,
            createdAt: true,
            status: true,
            manager: { select: { name: true } },
          },
        },
      },
    });

    // Клиент без единого КП этого заведения для сотрудника не существует —
    // 404, а не пустая карточка: иначе перебором id можно было бы вычитать
    // имена и телефоны чужих клиентов.
    if (!customer || customer.quotes.length === 0) {
      res.status(404).json({ error: 'Клиент не найден' });
      return;
    }

    const card: CustomerCard = {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      address: customer.address,
      notes: customer.notes,
      quotes: customer.quotes.map((quote) => ({
        id: quote.id,
        total: quote.total,
        createdAt: quote.createdAt.toISOString(),
        status: quote.status,
        managerName: quote.manager.name,
      })),
    };

    res.json(card);
  }),
);
