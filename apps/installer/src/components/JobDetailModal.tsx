import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { jobDetailSchema, jobListItemSchema, imageUploadResponseSchema, type JobDetail, type JobListItem, type JobStatus } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';

// Открывает адрес в карте телефона (Google Maps deep link — открывает
// нативное приложение, если оно есть, иначе веб-версию) — не геокодируем
// заранее, просто текстовый поиск по строке адреса.
function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

const STATUS_LABELS: Record<JobStatus, string> = {
  ASSIGNED: 'Назначено',
  EN_ROUTE: 'В пути',
  ON_SITE: 'На месте',
  DONE: 'Завершено',
  CANCELLED: 'Отменено',
};

// Только «вперёд» — как и на карточке в JobsPage, отмена (CANCELLED) здесь
// не показывается ни кнопкой, ни в этой модалке: это действие менеджера
// (см. ARCHITECTURE.md, «Модель Job»), не монтажника.
const NEXT_ACTION: Partial<Record<JobStatus, { status: JobStatus; label: string }>> = {
  ASSIGNED: { status: 'EN_ROUTE', label: 'Выехал' },
  EN_ROUTE: { status: 'ON_SITE', label: 'На месте' },
  ON_SITE: { status: 'DONE', label: 'Завершить' },
};

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

interface JobDetailModalProps {
  jobId: number;
  onClose: () => void;
}

export function JobDetailModal({ jobId, onClose }: JobDetailModalProps) {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [photoFile, setPhotoFile] = useState<File | null>(null);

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

  // Завершение (DONE) отдельной мутацией — только у неё есть необязательный
  // шаг загрузки фото перед сменой статуса (см. jobStatusUpdateSchema —
  // photoUrl необязателен, монтажника без камеры/сигнала не блокируем).
  const completeJob = useMutation({
    mutationFn: async (): Promise<{ updated: JobListItem; photoUrl?: string }> => {
      let photoUrl: string | undefined;
      if (photoFile) {
        const form = new FormData();
        form.append('file', photoFile);
        const uploaded = await apiFetch<unknown>('/images/upload', {
          method: 'POST',
          body: form,
          accessToken: accessToken ?? undefined,
        });
        photoUrl = imageUploadResponseSchema.parse(uploaded).url;
      }
      const data = await apiFetch<unknown>(`/jobs/${jobId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'DONE', photoUrl }),
        accessToken: accessToken ?? undefined,
      });
      return { updated: jobListItemSchema.parse(data), photoUrl };
    },
    onSuccess: ({ updated, photoUrl }) => {
      queryClient.setQueryData<JobListItem[]>(['jobs'], (prev) => prev?.map((j) => (j.id === updated.id ? updated : j)));
      queryClient.setQueryData<JobDetail>(['job', jobId], (prev) =>
        prev ? { ...prev, status: updated.status, photoUrl: photoUrl ?? prev.photoUrl } : prev,
      );
      setPhotoFile(null);
    },
  });

  function handlePhotoChange(e: ChangeEvent<HTMLInputElement>) {
    setPhotoFile(e.target.files?.[0] ?? null);
  }

  const nextAction = job ? NEXT_ACTION[job.status] : undefined;
  const isCompleting = nextAction?.status === 'DONE';

  return (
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

            {job.scheduledAt && <p className="text-sm text-gray-600">Запланировано: {formatDateTime(job.scheduledAt)}</p>}
            <p className="text-xs text-gray-500">Заявка создана: {formatDateTime(job.createdAt)}</p>

            {job.notes && (
              <div>
                <p className="text-xs font-medium text-gray-500">Заметка</p>
                <p className="text-sm text-gray-800">{job.notes}</p>
              </div>
            )}

            {job.photoUrl && (
              <div>
                <p className="mb-1 text-xs font-medium text-gray-500">Фото подтверждения</p>
                <img src={job.photoUrl} alt="Фото монтажа" className="h-32 w-32 rounded border border-gray-200 object-cover" />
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

            {isCompleting && !job.photoUrl && (
              <div>
                <label htmlFor="job-photo" className="block text-xs font-medium text-gray-500">
                  Фото подтверждения (необязательно)
                </label>
                <input id="job-photo" type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePhotoChange} className="mt-1 text-sm" />
              </div>
            )}

            {(updateStatus.isError || completeJob.isError) && (
              <p className="text-sm text-red-600">
                {(updateStatus.error ?? completeJob.error) instanceof ApiError
                  ? (updateStatus.error ?? completeJob.error)!.message
                  : 'Не удалось изменить статус'}
              </p>
            )}

            {nextAction && (
              <button
                type="button"
                disabled={updateStatus.isPending || completeJob.isPending}
                onClick={() => (isCompleting ? completeJob.mutate() : updateStatus.mutate(nextAction.status))}
                className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
              >
                {completeJob.isPending ? 'Сохранение…' : nextAction.label}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
