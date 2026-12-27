import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { jobListResponseSchema, jobListItemSchema, sortJobsByUrgency, ROLE_RANK, type JobListItem, type JobStatus } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';
import { isPushSupported, getExistingSubscription, subscribeToPush, unsubscribeFromPush } from '../lib/push';
import { isSoundSupported, unlockSound, playNewJobBeep } from '../lib/sound';
import { JobDetailModal } from '../components/JobDetailModal';

// Терминал стоит на стойке постоянно открытым — опрашиваем список сами,
// без WebSocket-инфраструктуры (см. ARCHITECTURE.md, «Что НЕ берём»). 15с —
// компромисс между «новый заказ увидели быстро» и нагрузкой на бэк от
// устройства, которое не закрывается часами.
const JOBS_POLL_INTERVAL_MS = 15_000;

const STATUS_LABELS: Record<JobStatus, string> = {
  ASSIGNED: 'Назначено',
  EN_ROUTE: 'В пути',
  ON_SITE: 'На месте',
  DONE: 'Завершено',
  CANCELLED: 'Отменено',
};

// Только «вперёд» по конечному автомату (см. JOB_STATUS_TRANSITIONS в
// @zenair/shared) — как и в apps/installer, отмену тут не показываем
// кнопкой (менеджер, который решит отменить, сделает это осознанно, не по
// случайному тапу в общем списке).
const NEXT_ACTION: Partial<Record<JobStatus, { status: JobStatus; label: string }>> = {
  ASSIGNED: { status: 'EN_ROUTE', label: 'Выехал' },
  EN_ROUTE: { status: 'ON_SITE', label: 'На месте' },
  ON_SITE: { status: 'DONE', label: 'Завершить' },
};

// Открывает адрес в карте — тот же приём, что в apps/installer.
function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

// Просрочена — запланированное время прошло, а статус ещё не финальный.
// Тот же критерий, что и в analytics/router.ts на бэке (overdueCount) и в
// apps/installer — считаем по уже загруженному списку, без отдельного запроса.
function isJobOverdue(job: JobListItem): boolean {
  return job.status !== 'DONE' && job.status !== 'CANCELLED' && job.scheduledAt != null && new Date(job.scheduledAt) < new Date();
}

// Кнопка появляется, только если браузер поддерживает push и он ещё не
// включён — терминал стоит на стойке постоянно открытым, но устройство
// новое для конкретного браузерного профиля нужно подписать один раз явным
// кликом (запрос разрешения не идёт автоматически, браузеры это блокируют).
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
        <button type="button" onClick={() => void handleSubscribe()} className="rounded px-3 py-2 text-sm font-medium text-brand hover:bg-panel">
          Включить уведомления
        </button>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

// GET /api/jobs отдаёт разное в зависимости от роли вошедшего (см.
// jobs/router.ts): MANAGER+ — все Job заведения (диспетчерская доска),
// INSTALLER — только свои (тот же список, что в apps/installer). Один
// компонент на оба случая — фронт не решает, что показывать, бэк уже отдал
// нужный срез. CLIENT получит 403 — обрабатываем как «доска недоступна».
function useJobs() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['jobs'],
    queryFn: async (): Promise<JobListItem[]> => {
      const data = await apiFetch<unknown>('/jobs', { accessToken: accessToken ?? undefined });
      return jobListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
    retry: false,
    refetchInterval: JOBS_POLL_INTERVAL_MS,
  });
}

// Появляется, только если браузер поддерживает Web Audio — по клику создаёт
// (или возобновляет) AudioContext прямо в обработчике клика, это и есть тот
// самый пользовательский жест, без которого браузеры звук глушат. Дальше
// эффект в DispatchBoardPage дергает playNewJobBeep() уже без жеста, пока
// вкладка открыта и контекст жив.
function SoundToggle({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  if (!isSoundSupported()) return null;
  return (
    <button
      type="button"
      onClick={onToggle}
      className="rounded px-3 py-2 text-sm font-medium text-gray-600 hover:bg-panel"
    >
      {enabled ? 'Звук: включён' : 'Включить звук'}
    </button>
  );
}

export default function DispatchBoardPage({ venueName }: { venueName: string }) {
  const { manager, logout } = useAuth();
  const { data: jobs, isLoading, isError, error } = useJobs();
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  // Отмена заявки — действие менеджера (см. ARCHITECTURE.md); с терминала
  // могут войти и MANAGER+, и сам INSTALLER по своему PIN, поэтому проверяем
  // ранг вошедшего, а не то, что мы вообще на диспетчерской доске.
  const canManage = manager != null && ROLE_RANK[manager.role] >= ROLE_RANK.MANAGER;

  const [soundEnabled, setSoundEnabled] = useState(false);
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Новый Job на опросе — сравниваем id с прошлым снимком списка, не с
  // отдельным «есть новое» запросом. seenJobIdsRef === null означает «ещё не
  // видели ни одного снимка» — на первой загрузке ничего не помечаем новым
  // и не играем звук, иначе это срабатывало бы при каждом открытии доски.
  // newJobIds — id, которые появились после первого снимка и ещё не были
  // открыты диспетчером; бейдж «Новое» на карточке живёт, пока карточку не
  // откроют (см. JobCard onOpen ниже), не по таймеру.
  const seenJobIdsRef = useRef<Set<number> | null>(null);
  const [newJobIds, setNewJobIds] = useState<Set<number>>(new Set());
  useEffect(() => {
    if (!jobs) return;
    const currentIds = new Set(jobs.map((j) => j.id));
    if (seenJobIdsRef.current) {
      const arrived = jobs.filter((j) => !seenJobIdsRef.current!.has(j.id)).map((j) => j.id);
      if (arrived.length > 0) {
        setNewJobIds((prev) => new Set([...prev, ...arrived]));
        if (soundEnabledRef.current) playNewJobBeep();
      }
    }
    seenJobIdsRef.current = currentIds;
  }, [jobs]);

  function openJob(jobId: number) {
    setSelectedJobId(jobId);
    setNewJobIds((prev) => {
      if (!prev.has(jobId)) return prev;
      const next = new Set(prev);
      next.delete(jobId);
      return next;
    });
  }

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-3">
        <div>
          <h1 className="text-lg font-semibold text-brand">{venueName}</h1>
          <p className="text-xs text-gray-500">{manager?.name || manager?.email}</p>
        </div>
        <div className="flex gap-2">
          {/* Полная навигация, не SPA-роут — обычный конструктор КП живёт в
              apps/web, отдельном бандле (см. ARCHITECTURE.md — «Терминал»,
              «Приём заказов»). Общая refresh-cookie переносит сессию без
              повторного входа. */}
          <a href="/" className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600">
            Новый заказ
          </a>
          <SoundToggle
            enabled={soundEnabled}
            onToggle={() => {
              if (!soundEnabled) unlockSound();
              setSoundEnabled((v) => !v);
            }}
          />
          <NotificationsButton />
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded px-3 py-2 text-sm font-medium text-gray-600 hover:bg-panel"
          >
            Сменить сотрудника
          </button>
        </div>
      </header>

      <main className="flex-1 space-y-3 p-4">
        {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
        {isError && (
          <p className="text-sm text-gray-500">
            {error instanceof ApiError && error.status === 403
              ? 'Список заявок недоступен для этой роли'
              : 'Не удалось загрузить заявки'}
          </p>
        )}
        {jobs?.length === 0 && <p className="text-sm text-gray-500">Нет заявок на монтаж</p>}
        {/* Ближайший scheduledAt наверх, завершённые/отменённые — вниз
            (см. sortJobsByUrgency в @zenair/shared) — диспетчеру важнее,
            куда монтажник едет раньше, а не что назначили последним. */}
        {jobs &&
          sortJobsByUrgency(jobs).map((job) => (
            <JobCard key={job.id} job={job} isNew={newJobIds.has(job.id)} onOpen={() => openJob(job.id)} />
          ))}
      </main>

      {selectedJobId != null && (
        <JobDetailModal jobId={selectedJobId} canManage={canManage} onClose={() => setSelectedJobId(null)} />
      )}
    </div>
  );
}

function JobCard({ job, isNew, onOpen }: { job: JobListItem; isNew: boolean; onOpen: () => void }) {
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
    // Клик по карточке открывает модалку с деталями; кнопка статуса ниже
    // останавливает всплытие, чтобы быстрый тап на неё не открывал модалку
    // заодно — это остаётся однокликовым действием, как и было.
    <article
      className={`cursor-pointer rounded border p-4 hover:border-brand ${overdue ? 'border-red-300 bg-red-50' : 'border-gray-200'}`}
      onClick={onOpen}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          {overdue && <p className="mb-1 text-xs font-semibold text-red-600">Просрочено</p>}
          <p className="font-medium text-gray-900">{job.clientName}</p>
          <p className="text-sm text-gray-600">{job.clientPhone}</p>
          {job.clientAddress && (
            <p className="text-sm text-gray-600">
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
          <p className="mt-1 text-xs text-gray-500">Монтажник: {job.installerName || job.installerEmail}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {/* Живёт, пока карточку не откроют (см. openJob в DispatchBoardPage) —
              не по таймеру, не привязано к прочтению push-уведомления. */}
          {isNew && (
            <span className="whitespace-nowrap rounded-full bg-blue-100 px-2.5 py-1 text-xs font-medium text-blue-700">Новое</span>
          )}
          <span className="whitespace-nowrap rounded-full bg-menu px-2.5 py-1 text-xs font-medium text-gray-800">
            {STATUS_LABELS[job.status]}
          </span>
        </div>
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
