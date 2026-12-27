import { useState } from 'react';

interface TotalsBarProps {
  discountPercent: number;
  discountedProducts: number;
  installationTotal: number;
  prepaymentPercent: number;
  total: number;
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={open ? 'rotate-180' : ''}
    >
      <polyline points="6 15 12 9 18 15" />
    </svg>
  );
}

// Итог — главное число в разговоре с клиентом, поэтому он не в потоке
// страницы (где уезжал под сгиб уже на двух-трёх позициях), а в закреплённой
// полосе над BottomBar. Разбивка по умолчанию свёрнута: на телефоне полоса
// не должна съедать экран.
export function TotalsBar({
  discountPercent,
  discountedProducts,
  installationTotal,
  prepaymentPercent,
  total,
}: TotalsBarProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="border-t border-gray-200 bg-white">
      <div className="mx-auto max-w-md px-4">
        {open && (
          <div className="space-y-1 border-b border-gray-100 py-2 text-sm text-gray-700">
            <div className="flex justify-between">
              <span>Оборудование{discountPercent > 0 ? ` (скидка ${discountPercent}%)` : ''}</span>
              <span data-testid="totals-equipment">{discountedProducts} BYN</span>
            </div>
            <div className="flex justify-between">
              <span>Монтаж</span>
              <span data-testid="totals-installation">{installationTotal} BYN</span>
            </div>
            {prepaymentPercent > 0 && (
              <div className="flex justify-between text-gray-500">
                <span>Предоплата</span>
                <span>{prepaymentPercent}%</span>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex w-full items-center justify-between py-2.5"
        >
          <span className="flex items-center gap-1 text-sm font-medium text-gray-600">
            Итого
            <ChevronIcon open={open} />
          </span>
          <span data-testid="totals-total" className="text-lg font-semibold text-gray-900">
            {total} BYN
          </span>
        </button>
      </div>
    </div>
  );
}
