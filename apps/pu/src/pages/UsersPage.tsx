import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  adminUserCreateSchema,
  adminUserListResponseSchema,
  venueListResponseSchema,
  roleSchema,
  userStatusSchema,
  type AdminUser,
  type AdminUserCreateInput,
  type AdminUserCreateFormValues,
  type Venue,
  type Role,
  type UserStatus,
} from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';
import { CrudPage } from '../crud/CrudPage';
import type { CrudConfig } from '../crud/types';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatusBadge } from '../components/StatusBadge';

const ROLE_LABELS: Record<Role, string> = {
  CLIENT: 'Клиент (сотрудник)',
  INSTALLER: 'Монтажник',
  MANAGER: 'Менеджер',
  ADMIN: 'Админ',
  SUPER_ADMIN: 'Супер-админ',
};

const STATUS_LABELS: Record<UserStatus, string> = {
  ACTIVE: 'Активен',
  DISABLED: 'Отключён',
  DELETED: 'Удалён',
};

function useAdminVenues() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['pu', 'admin', 'venues'],
    queryFn: async (): Promise<Venue[]> => {
      const data = await apiFetch<unknown>('/admin/venues', { accessToken: accessToken ?? undefined });
      return venueListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

// Перенос UsersPage.tsx из apps/web — самый нешаблонный раздел (роль
// зависит от заведения, редактирование строки — это не форма полей, а
// role-select + active-toggle + self-lock), поэтому мигрируется последним
// и опирается на renderExtraCreateFields/rowActions движка сильнее прочих.
export default function UsersPage() {
  const { data: venues } = useAdminVenues();

  const config: CrudConfig<AdminUser, AdminUserCreateFormValues, AdminUserCreateInput> = {
    title: 'Пользователи',
    queryKey: ['pu', 'admin', 'users'],
    listEndpoint: '/admin/users',
    listResponseSchema: adminUserListResponseSchema,
    createSchema: adminUserCreateSchema,
    createEndpoint: '/admin/users',
    createButtonLabel: 'Новый пользователь',
    getRowKey: (u) => u.id,
    columns: [
      { key: 'name', label: 'Имя', render: (u) => u.name || '—' },
      { key: 'email', label: 'Email' },
      { key: 'venueId', label: 'Заведение', render: (u) => venues?.find((v) => v.id === u.venueId)?.name ?? '—' },
      { key: 'status', label: 'Статус', render: (u) => <StatusBadge status={u.status} label={STATUS_LABELS[u.status]} /> },
    ],
    fields: [
      { name: 'email', label: 'Email' },
      { name: 'password', label: 'Пароль', type: 'text' },
      { name: 'name', label: 'Имя' },
    ],
    // Роль/заведение — не обычные текстовые поля: заведение появляется
    // только для MANAGER/CLIENT (см. needsVenue в исходной UsersPage.tsx),
    // а его опции приходят из отдельного /admin/venues, а не из списка
    // пользователей — оба случая не укладываются в CrudField.
    renderExtraCreateFields: (form) => {
      const role = form.watch('role');
      const needsVenue = role === 'MANAGER' || role === 'CLIENT';
      return (
        <>
          <div>
            <label htmlFor="user-role" className="block text-sm font-medium text-gray-700">
              Роль
            </label>
            <select
              id="user-role"
              defaultValue="MANAGER"
              className="mt-1 rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...form.register('role')}
            >
              {roleSchema.options.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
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
                className="mt-1 rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
                {...form.register('venueId', { setValueAs: (v) => (v === '' ? undefined : Number(v)) })}
              >
                <option value="">Выберите заведение</option>
                {venues?.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              {form.formState.errors.venueId && (
                <p className="mt-1 text-sm text-red-600">{String(form.formState.errors.venueId.message)}</p>
              )}
            </div>
          )}
        </>
      );
    },
    rowActions: (user, ctx) => <UserRowActions user={user} onDone={ctx.refresh} />,
  };

  return <CrudPage config={config} />;
}

function UserRowActions({ user, onDone }: { user: AdminUser; onDone: () => void }) {
  const { accessToken, manager: me } = useAuth();
  const isSelf = me?.id === user.id;
  const [pendingStatus, setPendingStatus] = useState<UserStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const updateRole = useMutation({
    mutationFn: async (role: Role) => {
      await apiFetch(`/admin/users/${user.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
        accessToken: accessToken ?? undefined,
      });
    },
    onSuccess: onDone,
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Не удалось изменить роль'),
  });

  const updateStatus = useMutation({
    mutationFn: async (status: UserStatus) => {
      await apiFetch(`/admin/users/${user.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
        accessToken: accessToken ?? undefined,
      });
    },
    onSuccess: onDone,
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Не удалось изменить статус'),
  });

  return (
    <div>
      <div className="flex items-center gap-2">
        <select
          value={user.role}
          disabled={isSelf || updateRole.isPending}
          onChange={(e) => {
            setError(null);
            updateRole.mutate(e.target.value as Role);
          }}
          className="rounded border border-gray-300 px-2 py-1 text-sm disabled:opacity-50"
        >
          {roleSchema.options.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </select>
        <select
          value={user.status}
          disabled={isSelf || updateStatus.isPending}
          onChange={(e) => {
            setError(null);
            setPendingStatus(e.target.value as UserStatus);
          }}
          className="rounded border border-gray-300 px-2 py-1 text-sm disabled:opacity-50"
        >
          {userStatusSchema.options.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
        {pendingStatus && (
          <ConfirmModal
            title="Изменение статуса"
            message="Действительно ли вы хотите изменить статус пользователя?"
            onConfirm={() => {
              updateStatus.mutate(pendingStatus);
              setPendingStatus(null);
            }}
            onCancel={() => setPendingStatus(null)}
          />
        )}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
