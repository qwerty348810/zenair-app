import { useQuery } from '@tanstack/react-query';
import { auditLogListResponseSchema, type AuditLogEntry } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch } from '../lib/api';
import { AuditLogTable } from '../components/AuditLogTable';
import { downloadAuditLogCsv } from '../lib/auditLogCsv';

function useAuditLogs() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['pu', 'audit-logs', 'own'],
    queryFn: async (): Promise<AuditLogEntry[]> => {
      const data = await apiFetch<unknown>('/audit-logs', { accessToken: accessToken ?? undefined });
      return auditLogListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

// Своя вкладка «Логи» — venue-scoped, бэк сам берёт venueId из
// req.manager.venueId (см. GET /api/audit-logs), без выбора. Кросс-
// заведенческие действия (например, правка справочника InstallationWork)
// сюда не попадают — venueId у них null.
export default function AuditLogPage() {
  const { data, isLoading, isError } = useAuditLogs();

  if (isLoading) {
    return <p className="text-sm text-gray-500">Загрузка…</p>;
  }
  if (isError || !data) {
    return <p className="text-sm text-red-600">Не удалось загрузить логи</p>;
  }

  return (
    <div className="max-w-4xl space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-800">Логи заведения</h2>
        {data.length > 0 && (
          <button
            type="button"
            onClick={() => downloadAuditLogCsv(data)}
            className="rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Скачать CSV
          </button>
        )}
      </div>
      <AuditLogTable entries={data} />
    </div>
  );
}
