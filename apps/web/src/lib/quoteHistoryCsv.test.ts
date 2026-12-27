import { describe, it, expect } from 'vitest';
import type { QuoteHistoryItem } from '@zenair/shared';
import { buildQuoteHistoryCsv } from './quoteHistoryCsv';

const quotes: QuoteHistoryItem[] = [
  {
    id: 1,
    clientName: 'Иван Иванов',
    clientPhone: '+375291234567',
    total: 1200,
    createdAt: '2026-08-07T10:00:00.000Z',
    managerName: 'Менеджер',
    managerEmail: 'manager@example.by',
    status: 'ACCEPTED',
  },
  {
    id: 2,
    clientName: 'Пётр Петров',
    clientPhone: '+375297654321',
    total: 900,
    createdAt: '2026-08-07T11:00:00.000Z',
    managerName: null,
    managerEmail: 'other@example.by',
    status: 'SENT',
  },
];

describe('buildQuoteHistoryCsv', () => {
  it('строит заголовок и строки, managerName null падает на managerEmail', () => {
    const csv = buildQuoteHistoryCsv(quotes);

    expect(csv).toContain('Дата,Клиент,Телефон,Менеджер,Сумма (BYN)');
    expect(csv).toContain('Иван Иванов,+375291234567,Менеджер,1200');
    expect(csv).toContain('Пётр Петров,+375297654321,other@example.by,900');
  });

  it('начинается с UTF-8 BOM (иначе Excel ломает кириллицу)', () => {
    const csv = buildQuoteHistoryCsv(quotes);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });

  it('экранирует запятые/кавычки в значениях по RFC 4180', () => {
    const csv = buildQuoteHistoryCsv([{ ...quotes[0], clientName: 'Иванов, Пётр "Директор"' }]);
    expect(csv).toContain('"Иванов, Пётр ""Директор"""');
  });
});
