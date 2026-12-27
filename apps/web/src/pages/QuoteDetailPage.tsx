import { useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  installerOptionListResponseSchema,
  jobListItemSchema,
  type InstallerOption,
  type QuoteDecisionInput,
  type QuoteDetail,
} from '@zenair/shared';
import { useQuoteDetail } from '../hooks/useQuoteDetail';
import { QuoteDocument } from '../components/QuoteDocument';
import { QuoteStatusBadge } from '../components/QuoteStatusBadge';
import { computeQuoteTotals } from '../lib/quoteWorks';
import { COMPANY_INFO } from '../lib/companyInfo';
import { buildQuoteFilename, exportQuotePdf, exportQuotePng } from '../lib/quoteExport';
import type { QuoteDocumentData } from '../lib/quoteDocumentData';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';

// Гарантия на монтаж — не часть снепшота Quote (в базе хранится только
// guarantee на оборудование, см. schema.prisma), в HomePage.tsx это тоже
// фиксированная константа, а не то, что менеджер выбирает — используем то
// же значение, что и там.
const GUARANTEE_INSTALLATION_MONTHS = 12;

// Просмотр/повторное скачивание одного КП из истории (Этап 11.10, см.
// PLAN.md) — тот же QuoteDocument, что и при первой печати в HomePage, но
// собранный из сохранённого снепшота, а не из текущего состояния билдера.
// banner не хранится в Quote вовсе (баннер решили не заводить в схему ради
// одного футера) — в истории всегда null, это осознанный пробел.
export default function QuoteDetailPage() {
  const { id } = useParams<{ id: string }>();
  const quoteId = Number(id);
  const { data: quote, isLoading, isError } = useQuoteDetail(quoteId);
  const documentRef = useRef<HTMLDivElement>(null);
  const [isExporting, setIsExporting] = useState(false);

  const documentData: QuoteDocumentData | null = useMemo(() => {
    if (!quote) return null;
    const totals = computeQuoteTotals(quote.items, quote.works, quote.discount);

    return {
      company: {
        name: quote.venueName,
        site: COMPANY_INFO.site,
        phone: quote.venuePhone,
        hours: COMPANY_INFO.hours,
        logoUrl: quote.venueLogoUrl ?? COMPANY_INFO.logoUrl,
      },
      client: { name: quote.client.name, phone: quote.client.phone, address: quote.client.address ?? undefined },
      items: quote.items.map((i) => ({ name: i.name, price: i.price, qty: i.qty, imageUrl: i.imageUrl ?? null, attributes: i.attributes ?? {} })),
      works: quote.works.map((w) => ({ code: w.code, title: w.title, price: w.price, qty: w.qty, isBase: w.isBase ?? false })),
      discountPercent: quote.discount,
      prepaymentPercent: quote.prepayment,
      equipmentSubtotal: totals.equipmentSubtotal,
      discountedProducts: totals.discountedProducts,
      installationTotal: totals.installationTotal,
      total: quote.total,
      guaranteeEquipmentMonths: quote.guarantee,
      guaranteeInstallationMonths: GUARANTEE_INSTALLATION_MONTHS,
      deliveryDays: quote.delivery,
      workDays: quote.dayWorks,
      banner: null,
      date: new Date(quote.createdAt),
    };
  }, [quote]);

  // exportQuotePng/exportQuotePdf сами ловят свои ошибки и показывают
  // window.alert (см. lib/quoteExport.tsx, reportExportError) — здесь ловить
  // нечего, isExporting только блокирует повторный клик на время генерации.
  const handleDownload = async (format: 'png' | 'pdf') => {
    if (!documentData) return;
    setIsExporting(true);
    try {
      const filename = buildQuoteFilename(documentData.client.name, format);
      if (format === 'png') {
        if (documentRef.current) await exportQuotePng(documentRef.current, filename);
      } else {
        await exportQuotePdf(documentData, filename);
      }
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3">
        <h1 className="text-lg font-semibold text-brand">КП №{Number.isFinite(quoteId) ? quoteId : '—'}</h1>
        <NavLink to="/history" className="text-sm font-medium text-gray-600 hover:text-brand">
          ← К истории
        </NavLink>
      </header>

      <main className="flex-1 p-4">
        {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
        {isError && <p className="text-sm text-red-600">Не удалось загрузить КП</p>}

        {documentData && (
          <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleDownload('png')}
                className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
              >
                Скачать PNG
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleDownload('pdf')}
                className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
              >
                Скачать PDF
              </button>
            </div>

            {quote && <QuoteStatusPanel quote={quote} />}

            {quote?.publicToken && <ShareLinkPanel token={quote.publicToken} />}

            {quote?.client.notes && (
              <div className="rounded border border-gray-200 bg-panel/40 p-3">
                <p className="text-xs font-medium text-gray-500">Заметка о клиенте</p>
                <p className="text-sm text-gray-800">{quote.client.notes}</p>
              </div>
            )}

            <CreateJobSection quoteId={quoteId} />

            <div className="overflow-x-auto rounded border border-gray-200">
              <QuoteDocument ref={documentRef} data={documentData} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function formatMoment(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Судьба КП: открыл ли клиент ссылку и чем всё кончилось. Согласие клиент
// обычно жмёт сам на публичной странице, но договориться могли и голосом —
// поэтому менеджер может отметить решение руками. Отказ всегда с причиной:
// без неё воронка покажет «отвалилось N КП» и ничего не объяснит.
function QuoteStatusPanel({ quote }: { quote: QuoteDetail }) {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const decide = useMutation({
    mutationFn: async (body: QuoteDecisionInput) => {
      await apiFetch<unknown>(`/quotes/${quote.id}/decision`, {
        method: 'PATCH',
        body: JSON.stringify(body),
        accessToken: accessToken ?? undefined,
      });
    },
    onSuccess: async () => {
      setError(null);
      setDeclining(false);
      setReason('');
      await queryClient.invalidateQueries({ queryKey: ['quotes', quote.id] });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Не удалось сохранить решение');
    },
  });

  return (
    <div className="rounded border border-gray-200 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <QuoteStatusBadge status={quote.status} />
        {quote.viewedAt && (
          <span className="text-xs text-gray-500">Клиент открыл {formatMoment(quote.viewedAt)}</span>
        )}
        {quote.decidedAt && quote.status !== 'VIEWED' && quote.status !== 'SENT' && (
          <span className="text-xs text-gray-500">· решение {formatMoment(quote.decidedAt)}</span>
        )}
      </div>

      <NavLink
        to={`/clients/${quote.clientId}`}
        className="mt-2 inline-block text-sm font-medium text-brand"
      >
        Все обращения этого клиента →
      </NavLink>

      {quote.declineReason && (
        <p className="mt-2 text-sm text-gray-700">Причина отказа: {quote.declineReason}</p>
      )}

      {declining ? (
        <div className="mt-3">
          <label htmlFor="decline-reason" className="block text-sm font-medium text-gray-700">
            Причина отказа
          </label>
          <input
            id="decline-reason"
            type="text"
            value={reason}
            maxLength={190}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Например: дорого, взял у конкурента"
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-brand focus:outline-none"
          />
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={reason.trim() === '' || decide.isPending}
              onClick={() => decide.mutate({ status: 'DECLINED', declineReason: reason.trim() })}
              className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              Сохранить отказ
            </button>
            <button
              type="button"
              onClick={() => {
                setDeclining(false);
                setError(null);
              }}
              className="rounded px-4 py-2 text-sm font-medium text-gray-600"
            >
              Отмена
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {quote.status !== 'ACCEPTED' && (
            <button
              type="button"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ status: 'ACCEPTED' })}
              className="rounded bg-green-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              Клиент согласился
            </button>
          )}
          {quote.status !== 'DECLINED' && (
            <button
              type="button"
              onClick={() => setDeclining(true)}
              className="rounded border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700"
            >
              Отметить отказ
            </button>
          )}
        </div>
      )}

      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}

// Ссылка на КП для заказчика (см. PublicQuotePage, /q/:token). Отправлять
// ссылку выгоднее, чем картинку: открывается с любого устройства и не
// теряется в переписке. На телефоне сразу поднимаем системный шер-шит с
// мессенджерами, на десктопе — кладём в буфер обмена.
function ShareLinkPanel({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/q/${token}`;

  const handleShare = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Коммерческое предложение', url });
        return;
      } catch (error) {
        // Пользователь сам закрыл шер-шит — не подменяем это копированием.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard недоступен (не https, старый браузер) — ссылка всё равно
      // видна текстом ниже, её можно выделить руками.
      setCopied(false);
    }
  };

  return (
    <div className="rounded border border-gray-200 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleShare()}
          className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600"
        >
          Отправить ссылку
        </button>
        {copied && <span className="text-sm font-medium text-green-700">Ссылка скопирована</span>}
      </div>
      <p className="mt-2 break-all text-xs text-gray-500">{url}</p>
    </div>
  );
}

// Кнопка «Создать заявку на монтаж» (apps/installer, см. ARCHITECTURE.md —
// «Модель Job»). Только MANAGER — POST /api/jobs гейтится тем же на бэке
// (venue-scoped guard), ADMIN/SUPER_ADMIN без venueId получили бы там 404
// «не привязаны к заведению», показывать им кнопку только чтобы она не
// работала — не нужно.
function CreateJobSection({ quoteId }: { quoteId: number }) {
  const { accessToken, manager } = useAuth();
  const [installerId, setInstallerId] = useState<number | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [createdJobId, setCreatedJobId] = useState<number | null>(null);
  const isManager = manager?.role === 'MANAGER';

  const { data: installers, isLoading } = useQuery({
    queryKey: ['jobs', 'installers'],
    queryFn: async (): Promise<InstallerOption[]> => {
      const data = await apiFetch<unknown>('/jobs/installers', { accessToken: accessToken ?? undefined });
      return installerOptionListResponseSchema.parse(data);
    },
    enabled: isManager && accessToken != null,
  });

  const createJob = useMutation({
    mutationFn: async () => {
      const data = await apiFetch<unknown>('/jobs', {
        method: 'POST',
        body: JSON.stringify({ quoteId, installerId }),
        accessToken: accessToken ?? undefined,
      });
      return jobListItemSchema.parse(data);
    },
    onSuccess: (job) => setCreatedJobId(job.id),
  });

  if (!isManager) return null;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (installerId === '') return;
    setError(null);
    try {
      await createJob.mutateAsync();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не удалось создать заявку на монтаж');
    }
  };

  if (createdJobId != null) {
    return <p className="text-sm font-medium text-green-700">Заявка на монтаж №{createdJobId} создана.</p>;
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2 rounded border border-gray-200 p-3">
      <div>
        <label htmlFor="job-installer" className="block text-sm font-medium text-gray-700">
          Монтажник
        </label>
        <select
          id="job-installer"
          value={installerId}
          onChange={(event) => setInstallerId(event.target.value === '' ? '' : Number(event.target.value))}
          disabled={isLoading}
          className="mt-1 rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
        >
          <option value="">Выберите…</option>
          {installers?.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name || i.email}
            </option>
          ))}
        </select>
      </div>
      <button
        type="submit"
        disabled={createJob.isPending || installerId === ''}
        className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
      >
        Создать заявку на монтаж
      </button>
      {!isLoading && installers?.length === 0 && (
        <p className="w-full text-xs text-gray-500">
          В заведении нет монтажников — добавьте через Панель управления.
        </p>
      )}
      {error && <p className="w-full text-sm text-red-600">{error}</p>}
    </form>
  );
}
