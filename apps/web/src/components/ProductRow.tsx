import type { Product } from '@zenair/shared';
import { getItemAttributeRows } from '../lib/quoteDocumentData';
import { formatProductPrice, isPreorder } from '../lib/preorder';

export interface SelectedProduct {
  product: Product;
  qty: number;
}

interface ProductRowProps {
  item: SelectedProduct;
  onChangeQty: (qty: number) => void;
  onRemove: () => void;
  // Только для ADMIN/SUPER_ADMIN: клик по фото/названию открывает окно цены.
  onEditPrice?: () => void;
}

export function ProductRow({ item, onChangeQty, onRemove, onEditPrice }: ProductRowProps) {
  const attrRows = getItemAttributeRows(item.product.attributes);
  const preorder = isPreorder(item.product);

  return (
    <li className={`rounded border px-3 py-2 ${preorder ? 'border-red-200 bg-red-50' : 'border-gray-200'}`}>
      <div className="flex items-center justify-between gap-3">
        <div
          className={`flex items-center gap-3 ${onEditPrice ? 'cursor-pointer' : ''}`}
          {...(onEditPrice
            ? {
                role: 'button',
                tabIndex: 0,
                'aria-label': `Изменить цену: ${item.product.name}`,
                onClick: onEditPrice,
                onKeyDown: (e: React.KeyboardEvent) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onEditPrice();
                  }
                },
              }
            : {})}
        >
          {item.product.imageUrl ? (
            <img
              src={item.product.imageUrl}
              alt={item.product.name}
              className="h-10 w-10 flex-shrink-0 rounded object-contain"
            />
          ) : (
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded bg-panel text-[10px] text-gray-600">
              нет фото
            </div>
          )}
          <div>
            <p className="text-sm font-medium text-gray-800">{item.product.name}</p>
            <p className="text-xs text-gray-500">{formatProductPrice(item.product)}</p>
            {preorder && <p className="text-xs font-medium text-red-700">Предзаказ</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={`Уменьшить количество: ${item.product.name}`}
            onClick={() => onChangeQty(Math.max(1, item.qty - 1))}
            className="h-7 w-7 rounded bg-panel text-sm hover:bg-gray-300"
          >
            −
          </button>
          <span className="w-6 text-center text-sm">{item.qty}</span>
          <button
            type="button"
            aria-label={`Увеличить количество: ${item.product.name}`}
            onClick={() => onChangeQty(item.qty + 1)}
            className="h-7 w-7 rounded bg-panel text-sm hover:bg-gray-300"
          >
            +
          </button>
          <button type="button" onClick={onRemove} aria-label="Удалить" className="ml-2 text-gray-500 hover:text-red-600">
            ✕
          </button>
        </div>
      </div>

      {attrRows.length > 0 && (
        <table className="mt-2 w-full border-t border-gray-100 pt-2 text-xs text-gray-600">
          <tbody>
            {attrRows.map((row) => (
              <tr key={row.label}>
                <td className="py-0.5 pr-3 text-gray-500">{row.label}</td>
                <td className="py-0.5 text-right font-medium text-gray-800">{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </li>
  );
}
