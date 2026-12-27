import { useState } from 'react';
import { productPriceUpdateSchema, type Product } from '@zenair/shared';
import { ApiError } from '../lib/api';

interface ProductPriceModalProps {
  product: Product;
  onSave: (price: number) => Promise<void>;
  onClose: () => void;
}

export function ProductPriceModal({ product, onSave, onClose }: ProductPriceModalProps) {
  const [value, setValue] = useState(product.price > 0 ? String(product.price) : '');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const normalized = value.trim().replace(',', '.');
    const parsed = productPriceUpdateSchema.safeParse({ price: normalized === '' ? undefined : Number(normalized) });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Некорректная цена');
      return;
    }
    if (parsed.data.price === product.price) {
      onClose();
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await onSave(parsed.data.price);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не удалось сохранить цену. Попробуйте ещё раз.');
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/30 px-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Цена кондиционера"
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-lg bg-white p-6 shadow-xl"
      >
        <h2 className="text-lg font-semibold text-gray-800">Цена кондиционера</h2>
        <p className="mt-2 text-sm text-gray-600">{product.name}</p>

        <label htmlFor="product-price" className="mt-4 block text-sm text-gray-700">
          Цена, BYN
        </label>
        <input
          id="product-price"
          type="text"
          inputMode="decimal"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
        />
        {error && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {error}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded px-4 py-2 text-sm font-medium text-gray-700 hover:bg-panel"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-50"
          >
            {isSaving ? 'Сохраняем…' : 'Сохранить'}
          </button>
        </div>
      </form>
    </div>
  );
}
