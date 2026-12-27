import type { UserStatus } from '@zenair/shared';

const STATUS_STYLES: Record<UserStatus, string> = {
  ACTIVE: 'bg-green-100 text-green-800',
  DISABLED: 'bg-orange-100 text-orange-800',
  DELETED: 'bg-red-100 text-red-800',
};

export function StatusBadge({ status, label }: { status: UserStatus; label: string }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}>
      {label}
    </span>
  );
}
