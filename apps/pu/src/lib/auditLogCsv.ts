import type { AuditLogEntry } from '@zenair/shared';
import { ACTION_LABELS, formatDateTime, formatValue } from '../components/AuditLogTable';

const HEADER = ['Когда', 'Кто', 'Действие', 'Заведение', 'Изменения'];

// Запятая/кавычка/перенос строки — оборачиваем в кавычки, внутренние
// кавычки удваиваем (стандартный CSV-эскейпинг, RFC 4180).
function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function changesToText(changes: AuditLogEntry['changes']): string {
  return Object.entries(changes)
    .map(([field, change]) => `${field}: ${formatValue(change.from)} → ${formatValue(change.to)}`)
    .join('; ');
}

export function buildAuditLogCsv(entries: AuditLogEntry[]): string {
  const rows = entries.map((entry) => [
    formatDateTime(entry.createdAt),
    entry.actorName || entry.actorEmail,
    `${ACTION_LABELS[entry.action] ?? entry.action} (${entry.targetType} #${entry.targetId})`,
    entry.venueId != null ? String(entry.venueId) : '—',
    changesToText(entry.changes),
  ]);
  const body = [HEADER, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  // BOM (\uFEFF, он же EF BB BF в байтах) — иначе Excel открывает кириллицу в
  // UTF-8 CSV битыми символами, хотя браузеры и текстовые редакторы читают
  // файл верно и без него.
  return '﻿' + body;
}

export function downloadAuditLogCsv(entries: AuditLogEntry[]): void {
  const csv = buildAuditLogCsv(entries);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `audit-log_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
