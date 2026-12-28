import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  adminUserCreateSchema,
  adminUserSchema,
  adminUserListResponseSchema,
  venueListResponseSchema,
  roleSchema,
  type AdminUser,
  type AdminUserCreateInput,
  type AdminUserCreateFormValues,
  type Venue,
  type Role,
} from '@zenair/shared';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';

const ROLE_LABELS: Record<Role, string> = {
  CLIENT: 'Клиент (сотрудник)',
  INSTALLER: 'Монтажник',
  MANAGER: 'Менеджер',
  ADMIN: 'Админ',
  SUPER_ADMIN: 'Супер-админ',
};

function useAdminUsers() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['admin', 'users'],
    queryFn: async (): Promise<AdminUser[]> => {
      const data = await apiFetch<unknown>('/admin/users', { accessToken: accessToken ?? undefined });
      return adminUserListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

function useAdminVenues() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['admin', 'venues'],
    queryFn: async (): Promise<Venue[]> => {
      const data = await apiFetch<unknown>('/admin/venues', { accessToken: accessToken ?? undefined });
      return venueListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

export default function UsersPage() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const { data: users, isLoading } = useAdminUsers();
  const { data: venues } = useAdminVenues();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AdminUserCreateFormValues, unknown, AdminUserCreateInput>({ resolver: zodResolver(adminUserCreateSchema), defaultValues: { role: 'MANAGER' } });
  const selectedRole = watch('role');
  const needsVenue = selectedRole === 'MANAGER' || selectedRole === 'CLIENT';

  const createUser = useMutation({
    mutationFn: async (input: AdminUserCreateInput): Promise<AdminUser> => {
      const data = await apiFetch<unknown>('/admin/users', {
        method: 'POST',
        body: JSON.stringify(input),
        accessToken: accessToken ?? undefined,
      });
      return adminUserSchema.parse(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      reset({ role: 'MANAGER' });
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

  const venueName = (venueId: number | null) => venues?.find((v) => v.id === venueId)?.name ?? '—';

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="rounded-lg border border-gray-200 p-4">
        <h2 className="mb-3 text-sm font-semibold text-gray-800">Новый пользователь</h2>
        <p className="mb-3 text-xs text-gray-500">
          Пароль придумываете сами и сообщаете человеку напрямую — регистрации нет, восстановления пароля тоже нет.
        </p>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <div>
            <label htmlFor="user-email" className="block text-sm font-medium text-gray-700">
              Email
            </label>
            <input
              id="user-email"
              type="email"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('email')}
            />
            {errors.email && <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>}
          </div>

          <div>
            <label htmlFor="user-password" className="block text-sm font-medium text-gray-700">
              Пароль
            </label>
            <input
              id="user-password"
              type="text"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('password')}
            />
            {errors.password && <p className="mt-1 text-sm text-red-600">{errors.password.message}</p>}
          </div>

          <div>
            <label htmlFor="user-name" className="block text-sm font-medium text-gray-700">
              Имя
            </label>
            <input
              id="user-name"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('name')}
            />
          </div>

          <div>
            <label htmlFor="user-role" className="block text-sm font-medium text-gray-700">
              Роль
            </label>
            <select
              id="user-role"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('role')}
            >
              {roleSchema.options.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </select>
          </div>

          {needsVenue && (
            <div>
              <label htmlFor="user-venue" className="block text-sm font-medium text-gray-700">
                Заведение
              </label>
              <select
                id="user-venue"
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
                {...register('venueId', { setValueAs: (v) => (v === '' ? undefined : Number(v)) })}
              >
                <option value="">Выберите заведение</option>
                {venues?.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              {errors.venueId && <p className="mt-1 text-sm text-red-600">{errors.venueId.message}</p>}
            </div>
          )}

          {formError && <p className="text-sm text-red-600">{formError}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
          >
            Создать пользователя
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-gray-800">Пользователи</h2>
        {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
        <ul className="space-y-2">
          {users?.map((user) => (
            <UserRow key={user.id} user={user} venueName={venueName(user.venueId)} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function UserRow({ user, venueName }: { user: AdminUser; venueName: string }) {
  const { accessToken, manager: me } = useAuth();
  const queryClient = useQueryClient();
  const isSelf = me?.id === user.id;

  const updateRole = useMutation({
    mutationFn: async (role: Role) => {
      await apiFetch(`/admin/users/${user.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
        accessToken: accessToken ?? undefined,
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });

  const updateActive = useMutation({
    mutationFn: async (active: boolean) => {
      await apiFetch(`/admin/users/${user.id}/active`, {
        method: 'PATCH',
        body: JSON.stringify({ active }),
        accessToken: accessToken ?? undefined,
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded border border-gray-200 p-3 text-sm">
      <div>
        <p className="font-medium text-gray-900">
          {user.name || user.email} {!user.active && <span className="text-xs text-red-600">(отключён)</span>}
        </p>
        <p className="text-gray-500">{user.name ? `${user.email} · ${venueName}` : venueName}</p>
      </div>
      <div className="flex items-center gap-2">
        <select
          value={user.role}
          disabled={isSelf || updateRole.isPending}
          onChange={(e) => updateRole.mutate(e.target.value as Role)}
          className="rounded border border-gray-300 px-2 py-1 text-sm disabled:opacity-50"
        >
          {roleSchema.options.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={isSelf || updateActive.isPending}
          onClick={() => updateActive.mutate(!user.active)}
          className="rounded px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-panel disabled:opacity-50"
        >
          {user.active ? 'Отключить' : 'Включить'}
        </button>
      </div>
    </li>
  );
}
