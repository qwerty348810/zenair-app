import { Router } from 'express';
import type { InstallationWork } from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { requireAuth } from '../auth/middleware';

export const installationWorksRouter = Router();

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

installationWorksRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const works = await prisma.installationWork.findMany({ orderBy: { sortOrder: 'asc' } });
    res.json(works.map(toInstallationWork));
  }),
);
