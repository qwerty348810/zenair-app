import type { QuoteHistoryItem } from '@zenair/shared';
import { downloadBlob } from './quoteExport';

const HEADER = ['Дата', 'Клиент', 'Телефон', 'Менеджер', 'Сумма (BYN)'];

// Тот же формат, что и в списке на экране (QuoteHistoryPage.tsx) — держим
// отдельной копией, а не общим импортом, чтобы страница и этот модуль,
// который она же использует, не образовывали циклическую зависимость.
function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// Запятая/кавычка/перенос строки — оборачиваем в кавычки, внутренние
// кавычки удваиваем (RFC 4180), тот же приём, что в apps/pu/auditLogCsv.ts.
function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function buildQuoteHistoryCsv(quotes: QuoteHistoryItem[]): string {
  const rows = quotes.map((q) => [
    formatDateTime(q.createdAt),
    q.clientName,
    q.clientPhone,
    q.managerName || q.managerEmail,
    String(q.total),
  ]);
  const body = [HEADER, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  // BOM — иначе Excel открывает кириллицу в UTF-8 CSV битыми символами.
  return '﻿' + body;
}

export function downloadQuoteHistoryCsv(quotes: QuoteHistoryItem[]): void {
  const csv = buildQuoteHistoryCsv(quotes);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, `история-кп_${new Date().toISOString().slice(0, 10)}.csv`);
}
