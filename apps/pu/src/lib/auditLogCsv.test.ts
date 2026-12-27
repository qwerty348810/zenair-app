import { describe, it, expect } from 'vitest';
import type { AuditLogEntry } from '@zenair/shared';
import { buildAuditLogCsv } from './auditLogCsv';

const entries: AuditLogEntry[] = [
  {
    id: 1,
    actorName: 'Менеджер',
    actorEmail: 'manager@example.by',
    action: 'venue.update',
    targetType: 'Venue',
    targetId: 10,
    venueId: 10,
    changes: { phone: { from: '+375291111111', to: '+375292222222' } },
    createdAt: '2026-08-07T10:00:00.000Z',
  },
  {
    id: 2,
    actorName: null,
    actorEmail: 'admin@example.by',
    action: 'installation_work.update',
    targetType: 'InstallationWork',
    targetId: 5,
    venueId: null,
    changes: { defaultPrice: { from: 80, to: 95 } },
    createdAt: '2026-08-07T11:00:00.000Z',
  },
];

describe('buildAuditLogCsv', () => {
  it('строит заголовок и строки с человекочитаемым действием и изменениями', () => {
    const csv = buildAuditLogCsv(entries);

    expect(csv).toContain('Когда,Кто,Действие,Заведение,Изменения');
    expect(csv).toContain('Менеджер');
    expect(csv).toContain('Изменение заведения (Venue #10)');
    expect(csv).toContain('phone: +375291111111 → +375292222222');
    // actorName null — падает на email; venueId null — «—».
    expect(csv).toContain('admin@example.by');
    expect(csv).toContain('Изменение монтажной работы (InstallationWork #5)');
    expect(csv).toContain('defaultPrice: 80 → 95');
  });

  it('начинается с UTF-8 BOM (иначе Excel ломает кириллицу)', () => {
    const csv = buildAuditLogCsv(entries);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });

  it('экранирует запятые/кавычки в значениях по RFC 4180', () => {
    const csv = buildAuditLogCsv([
      {
        ...entries[0],
        actorName: 'Иванов, Пётр "Директор"',
      },
    ]);
    expect(csv).toContain('"Иванов, Пётр ""Директор"""');
  });
});
