import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  venueUserCreateSchema,
  adminUserListResponseSchema,
  userStatusSchema,
  type AdminUser,
  type VenueUserCreateInput,
  type VenueUserCreateFormValues,
  type UserStatus,
} from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';
import { CrudPage } from '../crud/CrudPage';
import type { CrudConfig } from '../crud/types';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatusBadge } from '../components/StatusBadge';

const STATUS_LABELS: Record<UserStatus, string> = {
  ACTIVE: 'Активен',
  DISABLED: 'Отключён',
  DELETED: 'Удалён',
};

// Перенос VenueUsersPage.tsx из apps/web — в отличие от ADMIN-only
// «Пользователей» здесь только сотрудники (роль CLIENT) своего заведения,
// без выбора роли/заведения в форме (бэк проставляет их сам). Активность
// переключается прямо в строке — это не «редактирование полей», поэтому
// идёт через rowActions, а не через edit-конфиг движка.
const config: CrudConfig<AdminUser, VenueUserCreateFormValues, VenueUserCreateInput> = {
  title: 'Сотрудники',
  queryKey: ['pu', 'venue', 'users'],
  listEndpoint: '/venue/users',
  listResponseSchema: adminUserListResponseSchema,
  createSchema: venueUserCreateSchema,
  createEndpoint: '/venue/users',
  createButtonLabel: 'Новый сотрудник',
  getRowKey: (u) => u.id,
  columns: [
    { key: 'name', label: 'Имя', render: (u) => u.name || '—' },
    { key: 'email', label: 'Email' },
    { key: 'status', label: 'Статус', render: (u) => <StatusBadge status={u.status} label={STATUS_LABELS[u.status]} /> },
  ],
  fields: [
    { name: 'email', label: 'Email' },
    { name: 'password', label: 'Пароль', type: 'text' },
    { name: 'name', label: 'Имя' },
  ],
  rowActions: (user, ctx) => <UserStatusSelect user={user} onDone={ctx.refresh} />,
};

function UserStatusSelect({ user, onDone }: { user: AdminUser; onDone: () => void }) {
  const { accessToken } = useAuth();
  const [pendingStatus, setPendingStatus] = useState<UserStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const updateStatus = useMutation({
    mutationFn: async (status: UserStatus) => {
      await apiFetch(`/venue/users/${user.id}/status`, {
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
          value={user.status}
          disabled={updateStatus.isPending}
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

export default function VenueUsersPage() {
  return <CrudPage config={config} />;
}
