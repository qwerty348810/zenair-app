import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  venueUserCreateSchema,
  adminUserSchema,
  adminUserListResponseSchema,
  type AdminUser,
  type VenueUserCreateInput,
  type VenueUserCreateFormValues,
} from '@zenair/shared';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';

function useVenueUsers() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['venue', 'users'],
    queryFn: async (): Promise<AdminUser[]> => {
      const data = await apiFetch<unknown>('/venue/users', { accessToken: accessToken ?? undefined });
      return adminUserListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

// Часть с управлением заведением (см. ARCHITECTURE.md) — в отличие от
// ADMIN-only UsersPage здесь только сотрудники (роль CLIENT) своего
// заведения, без выбора роли/заведения в форме: бэк проставляет их сам.
export default function VenueUsersPage() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const { data: users, isLoading } = useVenueUsers();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<VenueUserCreateFormValues, unknown, VenueUserCreateInput>({ resolver: zodResolver(venueUserCreateSchema) });

  const createUser = useMutation({
    mutationFn: async (input: VenueUserCreateInput): Promise<AdminUser> => {
      const data = await apiFetch<unknown>('/venue/users', {
        method: 'POST',
        body: JSON.stringify(input),
        accessToken: accessToken ?? undefined,
      });
      return adminUserSchema.parse(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['venue', 'users'] });
      reset();
    },
  });

  const onSubmit = handleSubmit(async (input) => {
    setFormError(null);
    try {
      await createUser.mutateAsync(input);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Не удалось создать пользователя');
    }
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="rounded-lg border border-gray-200 p-4">
        <h2 className="mb-3 text-sm font-semibold text-gray-800">Новый сотрудник</h2>
        <p className="mb-3 text-xs text-gray-500">
          Пароль придумываете сами и сообщаете человеку напрямую — регистрации нет, восстановления пароля тоже нет.
        </p>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <div>
            <label htmlFor="venue-user-email" className="block text-sm font-medium text-gray-700">
              Email
            </label>
            <input
              id="venue-user-email"
              type="email"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('email')}
            />
            {errors.email && <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>}
          </div>

          <div>
            <label htmlFor="venue-user-password" className="block text-sm font-medium text-gray-700">
              Пароль
            </label>
            <input
              id="venue-user-password"
              type="text"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('password')}
            />
            {errors.password && <p className="mt-1 text-sm text-red-600">{errors.password.message}</p>}
          </div>

          <div>
            <label htmlFor="venue-user-name" className="block text-sm font-medium text-gray-700">
              Имя
            </label>
            <input
              id="venue-user-name"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('name')}
            />
          </div>

          {formError && <p className="text-sm text-red-600">{formError}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
          >
            Создать сотрудника
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-gray-800">Сотрудники</h2>
        {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
        <ul className="space-y-2">
          {users?.map((user) => (
            <VenueUserRow key={user.id} user={user} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function VenueUserRow({ user }: { user: AdminUser }) {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  const updateActive = useMutation({
    mutationFn: async (active: boolean) => {
      await apiFetch(`/venue/users/${user.id}/active`, {
        method: 'PATCH',
        body: JSON.stringify({ active }),
        accessToken: accessToken ?? undefined,
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['venue', 'users'] }),
  });

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded border border-gray-200 p-3 text-sm">
      <div>
        <p className="font-medium text-gray-900">
          {user.name || user.email} {!user.active && <span className="text-xs text-red-600">(отключён)</span>}
        </p>
        {user.name && <p className="text-gray-500">{user.email}</p>}
      </div>
      <button
        type="button"
        disabled={updateActive.isPending}
        onClick={() => updateActive.mutate(!user.active)}
        className="rounded px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-panel disabled:opacity-50"
      >
        {user.active ? 'Отключить' : 'Включить'}
      </button>
    </li>
  );
}
