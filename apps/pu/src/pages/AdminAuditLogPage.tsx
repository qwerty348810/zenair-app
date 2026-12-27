import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { auditLogListResponseSchema, venueListResponseSchema, type AuditLogEntry, type Venue } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';
import { AuditLogTable } from '../components/AuditLogTable';
import { downloadAuditLogCsv } from '../lib/auditLogCsv';

function useAdminVenues() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['pu', 'admin', 'venues'],
    queryFn: async (): Promise<Venue[]> => {
      const data = await apiFetch<unknown>('/admin/venues', { accessToken: accessToken ?? undefined });
      return venueListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

function useAuditLogs(venueId: number | null) {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['pu', 'audit-logs', 'admin', venueId],
    queryFn: async (): Promise<AuditLogEntry[]> => {
      const path = venueId != null ? `/audit-logs?venueId=${venueId}` : '/audit-logs';
      const data = await apiFetch<unknown>(path, { accessToken: accessToken ?? undefined });
      return auditLogListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

// Общий журнал (служебная часть, ADMIN+) — по умолчанию все заведения,
// выпадающий список даёт провалиться в одно конкретное (та же ручка, что и
// у venue-scoped AuditLogPage MANAGER, просто с явным venueId в query).
// «Очистить логи» — только SUPER_ADMIN (см. requireRole на бэке в
// audit/router.ts DELETE) — не рендерим кнопку для ADMIN вообще, чтобы не
// провоцировать клик по заведомо запрещённому действию.
export default function AdminAuditLogPage() {
  const { manager, accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [venueId, setVenueId] = useState<number | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const { data: venues } = useAdminVenues();
  const { data, isLoading, isError } = useAuditLogs(venueId);

  const clearLogs = useMutation({
    mutationFn: async () => {
      await apiFetch('/audit-logs', { method: 'DELETE', accessToken: accessToken ?? undefined });
    },
    onSuccess: () => {
      setConfirmingClear(false);
      void queryClient.invalidateQueries({ queryKey: ['pu', 'audit-logs'] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <label htmlFor="audit-log-venue" className="mr-2 text-sm font-medium text-gray-700">
            Заведение
          </label>
          <select
            id="audit-log-venue"
            value={venueId ?? ''}
            onChange={(e) => setVenueId(e.target.value === '' ? null : Number(e.target.value))}
            className="rounded border border-gray-300 px-2 py-1 text-sm"
          >
            <option value="">Все заведения</option>
            {venues?.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          {data && data.length > 0 && (
            <button
              type="button"
              onClick={() => downloadAuditLogCsv(data)}
              className="rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Скачать CSV
            </button>
          )}

          {manager?.role === 'SUPER_ADMIN' &&
            (confirmingClear ? (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-gray-700">Точно очистить все логи?</span>
              <button
                type="button"
                disabled={clearLogs.isPending}
                onClick={() => clearLogs.mutate()}
                className="rounded bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                Да, очистить
              </button>
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                className="rounded px-3 py-1.5 font-medium text-gray-600 hover:bg-panel"
              >
                Отмена
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingClear(true)}
              className="rounded border border-red-300 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50"
            >
              Очистить логи
            </button>
          ))}
        </div>
      </div>

      {clearLogs.isError && (
        <p className="text-sm text-red-600">
          {clearLogs.error instanceof ApiError ? clearLogs.error.message : 'Не удалось очистить логи'}
        </p>
      )}

      {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
      {isError && <p className="text-sm text-red-600">Не удалось загрузить логи</p>}
      {data && <AuditLogTable entries={data} />}
    </div>
  );
}
