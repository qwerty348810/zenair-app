import type { AuditLogEntry } from '@zenair/shared';

// Человекочитаемые подписи для action — свой словарь, не совпадает буквально
// со строками из apps/api/src/audit/log.ts (там технические action-ключи,
// здесь — то, что реально показываем в таблице). Экспортируется — тот же
// словарь переиспользует lib/auditLogCsv.ts, чтобы подписи в таблице и в
// выгруженном CSV не могли разъехаться.
export const ACTION_LABELS: Record<string, string> = {
  'manager.role.update': 'Смена роли сотрудника',
  'manager.active.update': 'Активация/деактивация сотрудника',
  'venue.update': 'Изменение заведения',
  'installation_work.update': 'Изменение монтажной работы',
};

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// unknown-значения из changes (before/after) — просто приводим к строке для
// показа, тип поля заранее неизвестен фронту (см. auditLogChangeSchema).
export function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'да' : 'нет';
  return String(value);
}

export function AuditLogTable({ entries }: { entries: AuditLogEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-gray-400">Записей пока нет</p>;
  }

  return (
    <div className="overflow-x-auto rounded border border-gray-200">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead className="bg-panel/40">
          <tr>
            <th className="px-3 py-2 text-left font-medium text-gray-600">Когда</th>
            <th className="px-3 py-2 text-left font-medium text-gray-600">Кто</th>
            <th className="px-3 py-2 text-left font-medium text-gray-600">Действие</th>
            <th className="px-3 py-2 text-left font-medium text-gray-600">Изменения</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {entries.map((entry) => (
            <tr key={entry.id}>
              <td className="whitespace-nowrap px-3 py-2 text-gray-500">{formatDateTime(entry.createdAt)}</td>
              <td className="whitespace-nowrap px-3 py-2 text-gray-800">{entry.actorName || entry.actorEmail}</td>
              <td className="px-3 py-2 text-gray-800">
                {ACTION_LABELS[entry.action] ?? entry.action}
                <span className="ml-1 text-xs text-gray-400">
                  ({entry.targetType} #{entry.targetId})
                </span>
              </td>
              <td className="px-3 py-2">
                <ul className="space-y-0.5">
                  {Object.entries(entry.changes).map(([field, change]) => (
                    <li key={field} className="text-xs text-gray-600">
                      <span className="font-medium">{field}</span>: {formatValue(change.from)} → {formatValue(change.to)}
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
