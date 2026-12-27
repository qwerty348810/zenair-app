import type { QuoteStatus } from '@zenair/shared';

// Подписи и цвета статуса КП — один источник и для списка истории, и для
// карточки КП, чтобы они не разъехались.
const STATUS_STYLES: Record<QuoteStatus, { label: string; className: string }> = {
  SENT: { label: 'Отправлено', className: 'bg-gray-100 text-gray-700' },
  VIEWED: { label: 'Просмотрено', className: 'bg-blue-100 text-blue-800' },
  ACCEPTED: { label: 'Принято', className: 'bg-green-100 text-green-800' },
  DECLINED: { label: 'Отказ', className: 'bg-red-100 text-red-800' },
};

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  SENT: STATUS_STYLES.SENT.label,
  VIEWED: STATUS_STYLES.VIEWED.label,
  ACCEPTED: STATUS_STYLES.ACCEPTED.label,
  DECLINED: STATUS_STYLES.DECLINED.label,
};

export function QuoteStatusBadge({ status }: { status: QuoteStatus }) {
  const { label, className } = STATUS_STYLES[status];
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${className}`}>{label}</span>
  );
}
