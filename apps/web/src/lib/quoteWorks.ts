import type { InstallationWork } from '@zenair/shared';
import { getWorkPrice, getWorkQty, type WorkOverride } from '../components/InstallationPanel';

export interface WorkSnapshot {
  code: string;
  title: string;
  price: number;
  qty: number;
  isBase: boolean;
}

// Базовая работа ("Монтаж оборудования") всегда в списке с кол-вом = сумме
// кондиционеров, остальные работы попадают в снепшот только если их qty > 0
// (см. PLAN.md — скидка бьёт только по оборудованию, монтаж отдельным списком).
// Базовая работа идёт последней строкой — сначала перечисляются выбранные
// доп. работы (дренаж, штробление и т.п.), а "Монтаж оборудования" как итоговая
// строка по количеству кондиционеров (см. документ КП, isBase управляет
// подписью "Монтаж за единицу x{qty}"). Используется и для тела POST /quotes,
// и для документа КП — одна логика, а не две копии.
export function buildWorkSnapshots(
  works: InstallationWork[] | undefined,
  workOverrides: Record<string, WorkOverride>,
  totalProductQty: number,
): WorkSnapshot[] {
  if (!works) return [];

  const baseWork = works.find((w) => w.isBase);

  return [
    ...works
      .filter((w) => !w.isBase && getWorkQty(w, workOverrides) > 0)
      .map((w) => ({
        code: w.code,
        title: w.title,
        price: getWorkPrice(w, workOverrides),
        qty: getWorkQty(w, workOverrides),
        isBase: false,
      })),
    ...(baseWork
      ? [
          {
            code: baseWork.code,
            title: baseWork.title,
            price: getWorkPrice(baseWork, workOverrides),
            qty: totalProductQty,
            isBase: true,
          },
        ]
      : []),
  ];
}

// Пересчёт итогов из уже готового снепшота (история КП, QuoteDetailPage.tsx)
// — проще формулы в HomePage.tsx, потому что снепшот не знает про
// workOverrides: qty/price в WorkSnapshot уже финальные, isBase не влияет на
// сумму (только на подпись в документе), достаточно просто просуммировать.
export function computeQuoteTotals(
  items: { price: number; qty: number }[],
  works: { price: number; qty: number }[],
  discountPercent: number,
): { equipmentSubtotal: number; discountedProducts: number; installationTotal: number; total: number } {
  const equipmentSubtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const discountedProducts = Math.floor(equipmentSubtotal * (1 - discountPercent / 100));
  const installationTotal = works.reduce((sum, w) => sum + w.price * w.qty, 0);

  return { equipmentSubtotal, discountedProducts, installationTotal, total: discountedProducts + installationTotal };
}
