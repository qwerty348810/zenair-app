import { describe, it, expect } from 'vitest';
import { healthResponseSchema, loginSchema, clientInputSchema, sortJobsByUrgency, type JobListItem } from './index';

describe('healthResponseSchema', () => {
  it('принимает валидный ответ', () => {
    expect(healthResponseSchema.parse({ status: 'ok', service: 'api' })).toEqual({
      status: 'ok',
      service: 'api',
    });
  });

  it('отклоняет неверный status', () => {
    expect(() => healthResponseSchema.parse({ status: 'fail', service: 'api' })).toThrow();
  });
});

describe('loginSchema', () => {
  it('принимает валидные данные логина', () => {
    expect(loginSchema.parse({ email: 'a@b.com', password: 'x' })).toEqual({
      email: 'a@b.com',
      password: 'x',
    });
  });

  it('отклоняет пустой пароль', () => {
    expect(() => loginSchema.parse({ email: 'a@b.com', password: '' })).toThrow();
  });
});

describe('clientInputSchema', () => {
  it('принимает имя и телефон, превращает пустой адрес в undefined', () => {
    expect(clientInputSchema.parse({ name: 'Иван', phone: '+375291234567', address: '' })).toEqual({
      name: 'Иван',
      phone: '+375291234567',
      address: undefined,
    });
  });

  it('отклоняет пустое имя', () => {
    expect(() => clientInputSchema.parse({ name: '', phone: '+375291234567' })).toThrow();
  });

  it('отклоняет слишком короткий телефон', () => {
    expect(() => clientInputSchema.parse({ name: 'Иван', phone: '123' })).toThrow();
  });
});

describe('sortJobsByUrgency', () => {
  function job(overrides: Partial<JobListItem>): JobListItem {
    return {
      id: 1,
      status: 'ASSIGNED',
      scheduledAt: null,
      createdAt: '2026-08-01T00:00:00.000Z',
      clientName: 'Клиент',
      clientPhone: '+375291234567',
      clientAddress: null,
      installerName: null,
      installerEmail: 'i@example.by',
      ...overrides,
    };
  }

  it('ставит ближайший scheduledAt наверх, без даты — после всех с датой', () => {
    const later = job({ id: 1, scheduledAt: '2026-08-10T12:00:00.000Z' });
    const sooner = job({ id: 2, scheduledAt: '2026-08-08T09:00:00.000Z' });
    const noDate = job({ id: 3, scheduledAt: null });

    expect(sortJobsByUrgency([later, noDate, sooner]).map((j) => j.id)).toEqual([2, 1, 3]);
  });

  it('опускает DONE/CANCELLED в конец независимо от scheduledAt', () => {
    const doneSoon = job({ id: 1, status: 'DONE', scheduledAt: '2026-08-01T09:00:00.000Z' });
    const cancelled = job({ id: 2, status: 'CANCELLED', scheduledAt: null });
    const active = job({ id: 3, status: 'ASSIGNED', scheduledAt: '2026-08-20T09:00:00.000Z' });

    expect(sortJobsByUrgency([doneSoon, active, cancelled]).map((j) => j.id)).toEqual([3, 1, 2]);
  });

  it('не мутирует исходный массив', () => {
    const original = [job({ id: 1, scheduledAt: '2026-08-10T00:00:00.000Z' }), job({ id: 2, scheduledAt: '2026-08-05T00:00:00.000Z' })];
    const copy = [...original];
    sortJobsByUrgency(original);
    expect(original).toEqual(copy);
  });
});
