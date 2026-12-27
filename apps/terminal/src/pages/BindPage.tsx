import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, terminalBindResponseSchema, type LoginInput } from '@zenair/shared';
import { apiFetch, ApiError } from '../lib/api';
import { setTerminalBinding, type TerminalBinding } from '../lib/terminalBinding';

interface Props {
  onBound(binding: TerminalBinding): void;
}

// Однократная привязка устройства к заведению (см. ARCHITECTURE.md —
// «Терминал»): обычный email/пароль менеджера, но НЕ через AuthContext —
// это не сессия этого человека на терминале, а разовый запрос, который
// возвращает только venueId/venueName (см. POST /auth/terminal-bind в
// apps/api — без токенов и cookie).
export default function BindPage({ onBound }: Props) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  const onSubmit = handleSubmit(async (data) => {
    setFormError(null);
    try {
      const res = await apiFetch<unknown>('/auth/terminal-bind', { method: 'POST', body: JSON.stringify(data) });
      const parsed = terminalBindResponseSchema.parse(res);
      const binding: TerminalBinding = { venueId: parsed.venueId, venueName: parsed.venueName };
      setTerminalBinding(binding);
      onBound(binding);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Не удалось привязать терминал');
    }
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4">
      <div className="w-full max-w-sm">
        <h1 className="mb-2 text-center text-2xl font-semibold text-brand">ZenAir — Терминал</h1>
        <p className="mb-6 text-center text-sm text-gray-500">
          Разовая привязка этого устройства к заведению. Войдите под менеджером заведения — дальше сотрудники будут
          заходить по PIN.
        </p>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="bind-email" className="block text-sm font-medium text-gray-700">
              Email
            </label>
            <input
              id="bind-email"
              type="email"
              autoComplete="email"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('email')}
            />
            {errors.email && <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>}
          </div>

          <div>
            <label htmlFor="bind-password" className="block text-sm font-medium text-gray-700">
              Пароль
            </label>
            <input
              id="bind-password"
              type="password"
              autoComplete="current-password"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('password')}
            />
            {errors.password && <p className="mt-1 text-sm text-red-600">{errors.password.message}</p>}
          </div>

          {formError && <p className="text-sm text-red-600">{formError}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded bg-brand py-2 font-medium text-white hover:bg-blue-600 disabled:opacity-60"
          >
            Привязать терминал
          </button>
        </form>
      </div>
    </main>
  );
}
