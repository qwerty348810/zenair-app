import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';

interface SyncResult {
  total: number;
  upserted: number;
  deactivated: number;
  skipped: { wcId: number; name: string; reason: string }[];
}

export default function SyncPage() {
  const { accessToken } = useAuth();
  const [error, setError] = useState<string | null>(null);

  const sync = useMutation({
    mutationFn: async (): Promise<SyncResult> =>
      apiFetch<SyncResult>('/admin/sync-products', { method: 'POST', accessToken: accessToken ?? undefined }),
  });

  const onClick = async () => {
    setError(null);
    try {
      await sync.mutateAsync();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не удалось синхронизировать каталог');
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <p className="text-sm text-gray-600">
        Подтягивает каталог из WooCommerce в заведение-источник (текущий каталог ZenAir). Другие заведения этот синк не
        затрагивает.
      </p>

      <button
        type="button"
        onClick={onClick}
        disabled={sync.isPending}
        className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
      >
        {sync.isPending ? 'Синхронизация…' : 'Синхронизировать'}
      </button>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {sync.data && (
        <div className="rounded border border-gray-200 p-3 text-sm">
          <p>Всего в WooCommerce: {sync.data.total}</p>
          <p>Обновлено/создано: {sync.data.upserted}</p>
          <p>Снято с публикации: {sync.data.deactivated}</p>
          {sync.data.skipped.length > 0 && (
            <div className="mt-2">
              <p className="font-medium text-gray-800">Пропущено ({sync.data.skipped.length}):</p>
              <ul className="list-inside list-disc text-gray-600">
                {sync.data.skipped.map((s) => (
                  <li key={s.wcId}>
                    {s.name} — {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
