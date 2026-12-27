import type { InstallationWork } from '@zenair/shared';

export interface WorkOverride {
  price?: number;
  qty?: number;
}

interface InstallationPanelProps {
  works: InstallationWork[] | undefined;
  isLoading: boolean;
  workOverrides: Record<string, WorkOverride>;
  onChangeQty: (code: string, qty: number) => void;
  onChangePrice: (code: string, price: number) => void;
  totalProductQty: number;
}

export function getWorkPrice(work: InstallationWork, overrides: Record<string, WorkOverride>): number {
  return overrides[work.code]?.price ?? work.defaultPrice;
}

export function getWorkQty(work: InstallationWork, overrides: Record<string, WorkOverride>): number {
  return overrides[work.code]?.qty ?? 0;
}

export function InstallationPanel({
  works,
  isLoading,
  workOverrides,
  onChangeQty,
  onChangePrice,
  totalProductQty,
}: InstallationPanelProps) {
  if (isLoading || !works) {
    return <p className="text-sm text-gray-500">Загрузка списка работ…</p>;
  }

  const baseWork = works.find((w) => w.isBase);
  const otherWorks = works.filter((w) => !w.isBase);

  return (
    <div className="space-y-3">
      {baseWork && (
        <div className="rounded border border-gray-200 px-3 py-2">
          <p className="text-sm font-medium text-gray-800">{baseWork.title}</p>
          <div className="mt-1 flex items-center justify-between">
            <p className="text-xs text-gray-500">× {totalProductQty} шт.</p>
            <input
              type="number"
              min={0}
              aria-label={`Цена: ${baseWork.title}`}
              value={getWorkPrice(baseWork, workOverrides)}
              onChange={(e) => onChangePrice(baseWork.code, Number(e.target.value))}
              className="w-20 rounded border border-gray-300 px-2 py-1 text-right text-sm focus:border-brand focus:outline-none"
            />
          </div>
        </div>
      )}

      <ul className="space-y-2">
        {otherWorks.map((work) => {
          const qty = getWorkQty(work, workOverrides);
          const price = getWorkPrice(work, workOverrides);
          return (
            <li
              key={work.code}
              className={`rounded border px-3 py-2 transition-colors ${
                qty > 0 ? 'border-brand/40 bg-menu/20' : 'border-gray-200'
              }`}
            >
              <p className="text-sm font-medium text-gray-800">{work.title}</p>
              <div className="mt-2 flex items-center justify-end gap-2">
                <input
                  type="number"
                  min={0}
                  aria-label={`Цена: ${work.title}`}
                  value={price}
                  onChange={(e) => onChangePrice(work.code, Number(e.target.value))}
                  className="w-16 flex-1 rounded border border-gray-300 px-1 py-1 text-right text-sm focus:border-brand focus:outline-none"
                />
                <button
                  type="button"
                  aria-label={`Уменьшить количество: ${work.title}`}
                  onClick={() => onChangeQty(work.code, Math.max(0, qty - 1))}
                  className="h-7 w-7 flex-shrink-0 rounded bg-panel text-sm hover:bg-gray-300"
                >
                  −
                </button>
                <span className="w-5 flex-shrink-0 text-center text-sm">{qty}</span>
                <button
                  type="button"
                  aria-label={`Увеличить количество: ${work.title}`}
                  onClick={() => onChangeQty(work.code, qty + 1)}
                  className="h-7 w-7 flex-shrink-0 rounded bg-panel text-sm hover:bg-gray-300"
                >
                  +
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
