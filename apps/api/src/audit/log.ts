import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma';

type Changes = Record<string, { from: unknown; to: unknown }>;

// Best-effort — как и push (см. push/send.ts): сбой записи в лог не должен
// ронять саму бизнес-операцию (смену роли, правку заведения и т.п.), ради
// которой этот вызов сделан. Логируем только если diffFields нашёл реальные
// изменения — PATCH с телом, совпадающим с текущими значениями, не создаёт
// пустую запись.
export async function logAudit(params: {
  actorId: number;
  action: string;
  targetType: string;
  targetId: number;
  venueId: number | null;
  changes: Changes;
}): Promise<void> {
  if (Object.keys(params.changes).length === 0) {
    return;
  }
  try {
    // changes — произвольный JSON (значения before/after могут быть чем
    // угодно из diffFields), тип уже сузили выше до Record<string,{from,to}>,
    // просто приводим для Prisma-колонки Json.
    await prisma.auditLog.create({ data: { ...params, changes: params.changes as Prisma.InputJsonValue } });
  } catch {
    // Молча теряем запись лога — см. комментарий выше про best-effort.
  }
}

// Сравнивает только перечисленные поля — вызывающий код сам решает, что
// из тела PATCH достойно попасть в лог (например, пароль/хеши — никогда).
export function diffFields<T extends Record<string, unknown>>(before: T, after: T, fields: (keyof T & string)[]): Changes {
  const changes: Changes = {};
  for (const field of fields) {
    if (before[field] !== after[field]) {
      changes[field] = { from: before[field], to: after[field] };
    }
  }
  return changes;
}
