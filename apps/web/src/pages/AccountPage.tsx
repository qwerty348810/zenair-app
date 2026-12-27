import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { NavLink } from 'react-router-dom';
import { pinSetSchema, PIN_LENGTH, type PinSetInput } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';

// Доступна любому авторизованному (как /history) — PIN нужен любой роли,
// которая работает с общего терминала (apps/terminal, см. ARCHITECTURE.md —
// «Терминал»): CLIENT/INSTALLER/MANAGER. Самообслуживание — менеджер не
// назначает PIN другим, каждый ставит себе сам (см. PATCH /api/auth/pin).
export default function AccountPage() {
  const { manager } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
        <h1 className="text-lg font-semibold text-brand">Мой профиль</h1>
        <NavLink to="/" className="text-sm font-medium text-gray-600 hover:text-brand">
          ← В приложение
        </NavLink>
      </header>

      <main className="mx-auto w-full max-w-md flex-1 space-y-6 p-4">
        <div className="rounded border border-gray-200 p-4 text-sm">
          <p className="font-medium text-gray-900">{manager?.name || manager?.email}</p>
          {manager?.name && <p className="text-gray-500">{manager.email}</p>}
        </div>

        <PinForm />
      </main>
    </div>
  );
}

function PinForm() {
  const { accessToken } = useAuth();
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PinSetInput>({ resolver: zodResolver(pinSetSchema) });

  const setPin = useMutation({
    mutationFn: async (input: PinSetInput) => {
      await apiFetch('/auth/pin', { method: 'PATCH', body: JSON.stringify(input), accessToken: accessToken ?? undefined });
    },
  });

  const onSubmit = handleSubmit(async (input) => {
    setSaved(false);
    try {
      await setPin.mutateAsync(input);
      setSaved(true);
      reset();
    } catch {
      // Ошибка уже видна через setPin.isError/error ниже, отдельно ловить нечего.
    }
  });

  return (
    <section className="rounded-lg border border-gray-200 p-4">
      <h2 className="mb-2 text-sm font-semibold text-gray-800">PIN для входа с терминала</h2>
      <p className="mb-3 text-xs text-gray-500">
        {PIN_LENGTH} цифры для быстрого входа с общего устройства в зале (apps/terminal), вместо email и пароля. Пока
        не задан — вас не будет в списке для выбора на терминале.
      </p>
      <form onSubmit={onSubmit} noValidate className="flex items-end gap-2">
        <div className="flex-1">
          <label htmlFor="pin" className="block text-sm font-medium text-gray-700">
            Новый PIN
          </label>
          <input
            id="pin"
            type="password"
            inputMode="numeric"
            maxLength={PIN_LENGTH}
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
            {...register('pin')}
          />
          {errors.pin && <p className="mt-1 text-sm text-red-600">{errors.pin.message}</p>}
        </div>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
        >
          Сохранить
        </button>
      </form>
      {saved && <p className="mt-2 text-sm text-green-600">PIN сохранён</p>}
      {setPin.isError && (
        <p className="mt-2 text-sm text-red-600">
          {setPin.error instanceof ApiError ? setPin.error.message : 'Не удалось сохранить PIN'}
        </p>
      )}
    </section>
  );
}
