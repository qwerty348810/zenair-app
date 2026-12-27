import { useEffect, useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { jobListResponseSchema, jobListItemSchema, sortJobsByUrgency, type JobListItem, type JobStatus } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';
import { isPushSupported, getExistingSubscription, subscribeToPush, unsubscribeFromPush } from '../lib/push';
import { JobDetailModal } from '../components/JobDetailModal';

const STATUS_LABELS: Record<JobStatus, string> = {
  ASSIGNED: 'Назначено',
  EN_ROUTE: 'В пути',
  ON_SITE: 'На месте',
  DONE: 'Завершено',
  CANCELLED: 'Отменено',
};

// Только «вперёд» по конечному автомату (см. JOB_STATUS_TRANSITIONS в
// @zenair/shared) — отмена (CANCELLED) осознанно не показывается монтажнику,
// это действие менеджера (решено в ARCHITECTURE.md, «Модель Job»). Бэк
// технически не запрещает монтажнику отменить свою Job, но эта кнопка здесь
// не нужна.
const NEXT_ACTION: Partial<Record<JobStatus, { status: JobStatus; label: string }>> = {
  ASSIGNED: { status: 'EN_ROUTE', label: 'Выехал' },
  EN_ROUTE: { status: 'ON_SITE', label: 'На месте' },
  ON_SITE: { status: 'DONE', label: 'Завершить' },
};

// Финальные статусы уходят во вкладку «Завершённые» — без этого разделения
// список копится вечно (GET /api/jobs у INSTALLER отдаёт всё без фильтра
// по статусу), и через пару месяцев работы активные заявки тонут среди
// старых DONE/CANCELLED.
const FINAL_STATUSES: JobStatus[] = ['DONE', 'CANCELLED'];

// Открывает адрес в карте телефона — тот же приём, что в JobDetailModal.
function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

// Просрочена — запланированное время прошло, а статус ещё не финальный.
// Тот же критерий, что и в analytics/router.ts на бэке (overdueCount), но
// здесь не нужен отдельный запрос — считаем прямо по уже загруженному
// списку, статус и scheduledAt в нём уже есть.
function isJobOverdue(job: JobListItem): boolean {
  return !FINAL_STATUSES.includes(job.status) && job.scheduledAt != null && new Date(job.scheduledAt) < new Date();
}

// Кнопка появляется только там, где push вообще поддержан браузером и ещё
// не включён — запрос разрешения обязан идти по явному клику пользователя,
// автоматически на маунте браузеры его либо игнорируют, либо блокируют.
function NotificationsButton() {
  const { accessToken } = useAuth();
  const [status, setStatus] = useState<'checking' | 'unsupported' | 'subscribed' | 'off'>('checking');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isPushSupported()) {
      setStatus('unsupported');
      return;
    }
    void getExistingSubscription().then((sub) => setStatus(sub ? 'subscribed' : 'off'));
  }, []);

  async function handleSubscribe() {
    if (!accessToken) return;
    setError(null);
    try {
      await subscribeToPush(accessToken);
      setStatus('subscribed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось включить уведомления');
    }
  }

  async function handleUnsubscribe() {
    if (!accessToken) return;
    setError(null);
    try {
      await unsubscribeFromPush(accessToken);
      setStatus('off');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выключить уведомления');
    }
  }

  if (status === 'checking' || status === 'unsupported') {
    return null;
  }

  return (
    <div className="text-right">
      {status === 'subscribed' ? (
        <button type="button" onClick={() => void handleUnsubscribe()} className="text-xs text-gray-400 hover:text-gray-600 hover:underline">
          Уведомления включены — выключить
        </button>
      ) : (
        <button type="button" onClick={() => void handleSubscribe()} className="rounded px-3 py-1.5 text-sm font-medium text-brand hover:bg-panel">
          Включить уведомления
        </button>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

function useJobs() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['jobs'],
    queryFn: async (): Promise<JobListItem[]> => {
      const data = await apiFetch<unknown>('/jobs', { accessToken: accessToken ?? undefined });
      return jobListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

export default function JobsPage() {
  const { manager, logout } = useAuth();
  const { data: jobs, isLoading, isError } = useJobs();
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [tab, setTab] = useState<'active' | 'history'>('active');

  // На вкладке «Активные» ближайший scheduledAt важнее того, когда заявка
  // создана в базе (см. sortJobsByUrgency в @zenair/shared) — монтажник
  // видит наверху то, куда ехать раньше, а не то, что назначили последним.
  const activeJobs = jobs && sortJobsByUrgency(jobs.filter((j) => !FINAL_STATUSES.includes(j.status)));
  const historyJobs = jobs?.filter((j) => FINAL_STATUSES.includes(j.status));
  const shownJobs = tab === 'active' ? activeJobs : historyJobs;

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
        <div>
          <h1 className="text-lg font-semibold text-brand">Мои заявки</h1>
          {manager?.name && <p className="text-xs text-gray-500">{manager.name}</p>}
        </div>
        <div className="flex items-center gap-3">
          <NotificationsButton />
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-panel"
          >
            Выйти
          </button>
        </div>
      </header>

      <div className="flex gap-2 border-b border-gray-200 px-4 pt-2">
        <button
          type="button"
          onClick={() => setTab('active')}
          className={`rounded-t px-3 py-1.5 text-sm font-medium ${tab === 'active' ? 'border-b-2 border-brand text-brand' : 'text-gray-500'}`}
        >
          Активные{activeJobs ? ` (${activeJobs.length})` : ''}
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`rounded-t px-3 py-1.5 text-sm font-medium ${tab === 'history' ? 'border-b-2 border-brand text-brand' : 'text-gray-500'}`}
        >
          Завершённые{historyJobs ? ` (${historyJobs.length})` : ''}
        </button>
      </div>

      <main className="flex-1 space-y-3 p-4">
        {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
        {isError && <p className="text-sm text-red-600">Не удалось загрузить заявки</p>}
        {shownJobs?.length === 0 && (
          <p className="text-sm text-gray-500">{tab === 'active' ? 'Пока нет назначенных заявок' : 'Завершённых заявок пока нет'}</p>
        )}
        {shownJobs?.map((job) => (
          <JobCard key={job.id} job={job} onOpen={() => setSelectedJobId(job.id)} />
        ))}
      </main>

      {selectedJobId != null && <JobDetailModal jobId={selectedJobId} onClose={() => setSelectedJobId(null)} />}
    </div>
  );
}

function JobCard({ job, onOpen }: { job: JobListItem; onOpen: () => void }) {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  const updateStatus = useMutation({
    mutationFn: async (status: JobStatus): Promise<JobListItem> => {
      const data = await apiFetch<unknown>(`/jobs/${job.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
        accessToken: accessToken ?? undefined,
      });
      return jobListItemSchema.parse(data);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<JobListItem[]>(['jobs'], (prev) =>
        prev?.map((j) => (j.id === updated.id ? updated : j)),
      );
    },
  });

  const nextAction = NEXT_ACTION[job.status];
  const overdue = isJobOverdue(job);

  return (
    <article
      className={`cursor-pointer rounded border p-4 hover:border-brand ${overdue ? 'border-red-300 bg-red-50' : 'border-gray-200'}`}
      onClick={onOpen}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          {overdue && <p className="mb-1 text-xs font-semibold text-red-600">Просрочено</p>}
          <p className="font-medium text-gray-900">{job.clientName}</p>
          {/* tel: остаётся кликабельным сам по себе — не перехватываем клик, звонок важнее модалки. */}
          <a href={`tel:${job.clientPhone}`} className="text-sm text-brand hover:underline" onClick={(e) => e.stopPropagation()}>
            {job.clientPhone}
          </a>
          {job.clientAddress && (
            <p className="mt-1 text-sm text-gray-600">
              {job.clientAddress}{' '}
              <a
                href={mapsUrl(job.clientAddress)}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-brand hover:underline"
              >
                (на карте)
              </a>
            </p>
          )}
        </div>
        <span className="whitespace-nowrap rounded-full bg-menu px-2.5 py-1 text-xs font-medium text-gray-800">
          {STATUS_LABELS[job.status]}
        </span>
      </div>

      {nextAction && (
        <button
          type="button"
          disabled={updateStatus.isPending}
          onClick={(e) => {
            e.stopPropagation();
            updateStatus.mutate(nextAction.status);
          }}
          className="mt-3 rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
        >
          {nextAction.label}
        </button>
      )}

      {updateStatus.isError && (
        <p className="mt-2 text-sm text-red-600">
          {updateStatus.error instanceof ApiError ? updateStatus.error.message : 'Не удалось изменить статус'}
        </p>
      )}
    </article>
  );
}
