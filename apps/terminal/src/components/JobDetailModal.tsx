import { useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { jobDetailSchema, jobListItemSchema, JOB_STATUS_TRANSITIONS, type JobDetail, type JobListItem, type JobStatus } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';

const STATUS_LABELS: Record<JobStatus, string> = {
  ASSIGNED: 'Назначено',
  EN_ROUTE: 'В пути',
  ON_SITE: 'На месте',
  DONE: 'Завершено',
  CANCELLED: 'Отменено',
};

const NEXT_ACTION: Partial<Record<JobStatus, { status: JobStatus; label: string }>> = {
  ASSIGNED: { status: 'EN_ROUTE', label: 'Выехал' },
  EN_ROUTE: { status: 'ON_SITE', label: 'На месте' },
  ON_SITE: { status: 'DONE', label: 'Завершить' },
};

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// Открывает адрес в карте — тот же приём, что в apps/installer.
function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

// Значение для <input type="datetime-local"> — из локальных, не UTC-компонент
// Date (job.scheduledAt приходит ISO-строкой в UTC), иначе при открытии формы
// время съезжало бы на разницу с часовым поясом.
function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface JobDetailModalProps {
  jobId: number;
  onClose: () => void;
  // Отмена заявки и правка заметки/времени — только MANAGER+ (см.
  // ARCHITECTURE.md, «Модель Job»: это действия менеджера, монтажнику их не
  // показываем даже здесь, только исполнение — смену статуса вперёд).
  canManage: boolean;
}

export function JobDetailModal({ jobId, onClose, canManage }: JobDetailModalProps) {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [scheduledAtDraft, setScheduledAtDraft] = useState('');

  const { data: job, isLoading, isError } = useQuery({
    queryKey: ['job', jobId],
    queryFn: async (): Promise<JobDetail> => {
      const data = await apiFetch<unknown>(`/jobs/${jobId}`, { accessToken: accessToken ?? undefined });
      return jobDetailSchema.parse(data);
    },
  });

  const updateStatus = useMutation({
    mutationFn: async (status: JobStatus): Promise<JobListItem> => {
      const data = await apiFetch<unknown>(`/jobs/${jobId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
        accessToken: accessToken ?? undefined,
      });
      return jobListItemSchema.parse(data);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<JobListItem[]>(['jobs'], (prev) => prev?.map((j) => (j.id === updated.id ? updated : j)));
      queryClient.setQueryData<JobDetail>(['job', jobId], (prev) => (prev ? { ...prev, status: updated.status } : prev));
    },
  });

  const updateDetails = useMutation({
    mutationFn: async (input: { notes: string; scheduledAt: string }): Promise<JobDetail> => {
      const data = await apiFetch<unknown>(`/jobs/${jobId}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
        accessToken: accessToken ?? undefined,
      });
      return jobDetailSchema.parse(data);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<JobDetail>(['job', jobId], updated);
      setIsEditing(false);
    },
  });

  function startEditing() {
    setNotesDraft(job?.notes ?? '');
    setScheduledAtDraft(job?.scheduledAt ? toDatetimeLocalValue(job.scheduledAt) : '');
    setIsEditing(true);
  }

  const nextAction = job ? NEXT_ACTION[job.status] : undefined;
  const canTransitionToCancelled = job ? JOB_STATUS_TRANSITIONS[job.status].includes('CANCELLED') : false;

  return (
    // Клик по подложке закрывает модалку, клик по самой карточке — нет
    // (stopPropagation), иначе любой клик внутри тоже бы всплыл до подложки.
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded bg-white p-4 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <h2 className="text-lg font-semibold text-brand">Заявка на монтаж</h2>
          <button type="button" onClick={onClose} className="rounded px-2 py-1 text-sm text-gray-500 hover:bg-panel">
            Закрыть
          </button>
        </div>

        {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
        {isError && <p className="text-sm text-red-600">Не удалось загрузить заявку</p>}

        {job && (
          <div className="space-y-4">
            <span className="inline-block rounded-full bg-menu px-2.5 py-1 text-xs font-medium text-gray-800">
              {STATUS_LABELS[job.status]}
            </span>

            <div>
              <p className="font-medium text-gray-900">{job.client.name}</p>
              <a href={`tel:${job.client.phone}`} className="text-sm text-brand hover:underline">
                {job.client.phone}
              </a>
              {job.client.address && (
                <p className="text-sm text-gray-600">
                  {job.client.address}{' '}
                  <a href={mapsUrl(job.client.address)} target="_blank" rel="noreferrer" className="text-brand hover:underline">
                    (на карте)
                  </a>
                </p>
              )}
            </div>

            <p className="text-sm text-gray-600">Монтажник: {job.installer.name || job.installer.email}</p>

            {job.photoUrl && (
              <div>
                <p className="mb-1 text-xs font-medium text-gray-500">Фото подтверждения</p>
                <img src={job.photoUrl} alt="Фото монтажа" className="h-32 w-32 rounded border border-gray-200 object-cover" />
              </div>
            )}

            <p className="text-xs text-gray-500">Заявка создана: {formatDateTime(job.createdAt)}</p>

            {isEditing ? (
              <div className="space-y-2 rounded border border-gray-200 p-3">
                <label className="block text-xs font-medium text-gray-500" htmlFor="job-scheduled-at">
                  Запланировано
                </label>
                <input
                  id="job-scheduled-at"
                  type="datetime-local"
                  value={scheduledAtDraft}
                  onChange={(e) => setScheduledAtDraft(e.target.value)}
                  className="w-full rounded border border-gray-300 px-2 py-1 text-sm"
                />
                <label className="block text-xs font-medium text-gray-500" htmlFor="job-notes">
                  Заметка
                </label>
                <textarea
                  id="job-notes"
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  rows={3}
                  className="w-full rounded border border-gray-300 px-2 py-1 text-sm"
                />
                {updateDetails.isError && (
                  <p className="text-sm text-red-600">
                    {updateDetails.error instanceof ApiError ? updateDetails.error.message : 'Не удалось сохранить'}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={updateDetails.isPending}
                    onClick={() => updateDetails.mutate({ notes: notesDraft, scheduledAt: scheduledAtDraft })}
                    className="rounded bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
                  >
                    Сохранить
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="rounded px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-panel"
                  >
                    Отмена
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                {job.scheduledAt && <p className="text-sm text-gray-600">Запланировано: {formatDateTime(job.scheduledAt)}</p>}
                {job.notes && (
                  <div>
                    <p className="text-xs font-medium text-gray-500">Заметка</p>
                    <p className="text-sm text-gray-800">{job.notes}</p>
                  </div>
                )}
                {canManage && (
                  <button type="button" onClick={startEditing} className="text-sm text-brand hover:underline">
                    {job.scheduledAt || job.notes ? 'Изменить' : 'Добавить заметку/время'}
                  </button>
                )}
              </div>
            )}

            <div>
              <p className="mb-1 text-xs font-medium text-gray-500">Оборудование</p>
              <ul className="space-y-1 text-sm">
                {job.items.map((item, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span>
                      {item.name} × {item.qty}
                    </span>
                    <span className="whitespace-nowrap">{item.price * item.qty} BYN</span>
                  </li>
                ))}
                {job.items.length === 0 && <li className="text-gray-400">Нет позиций</li>}
              </ul>
            </div>

            <div>
              <p className="mb-1 text-xs font-medium text-gray-500">Работы</p>
              <ul className="space-y-1 text-sm">
                {job.works.map((work, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span>
                      {work.title} × {work.qty}
                    </span>
                    <span className="whitespace-nowrap">{work.price * work.qty} BYN</span>
                  </li>
                ))}
                {job.works.length === 0 && <li className="text-gray-400">Нет работ</li>}
              </ul>
            </div>

            <div className="flex justify-between border-t border-gray-200 pt-2 font-medium">
              <span>Итого</span>
              <span>{job.total} BYN</span>
            </div>

            {updateStatus.isError && (
              <p className="text-sm text-red-600">
                {updateStatus.error instanceof ApiError ? updateStatus.error.message : 'Не удалось изменить статус'}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {nextAction && (
                <button
                  type="button"
                  disabled={updateStatus.isPending}
                  onClick={() => updateStatus.mutate(nextAction.status)}
                  className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
                >
                  {nextAction.label}
                </button>
              )}
              {canManage && canTransitionToCancelled && (
                <button
                  type="button"
                  disabled={updateStatus.isPending}
                  onClick={() => updateStatus.mutate('CANCELLED')}
                  className="rounded border border-red-300 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
                >
                  Отменить заявку
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
