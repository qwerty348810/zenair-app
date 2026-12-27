import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { publicQuoteSchema, type PublicQuote } from '@zenair/shared';
import { QuoteDocument } from '../components/QuoteDocument';
import { DocumentPreview } from '../components/DocumentPreview';
import { computeQuoteTotals } from '../lib/quoteWorks';
import { COMPANY_INFO } from '../lib/companyInfo';
import type { QuoteDocumentData } from '../lib/quoteDocumentData';
import { ApiError, apiFetch } from '../lib/api';

// Гарантия на монтаж не хранится в снепшоте Quote (в базе только guarantee на
// оборудование) — та же константа, что в HomePage/QuoteDetailPage.
const GUARANTEE_INSTALLATION_MONTHS = 12;

/**
 * КП глазами заказчика: `/q/:token`, без авторизации (см.
 * quotes/publicRouter.ts). Раньше КП уходило клиенту картинкой в мессенджер —
 * по ссылке его можно открыть с любого устройства, а нам видно, что документ
 * вообще открывали.
 */
export default function PublicQuotePage() {
  const { token } = useParams<{ token: string }>();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['public-quote', token],
    queryFn: async (): Promise<PublicQuote> => {
      const raw = await apiFetch<unknown>(`/public/quotes/${token}`);
      return publicQuoteSchema.parse(raw);
    },
    enabled: Boolean(token),
    retry: false,
  });

  // Ответ сервера про согласие держим отдельно от загруженного КП: перезапрашивать
  // весь документ ради одного изменившегося статуса незачем.
  const [accepted, setAccepted] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  const accept = useMutation({
    mutationFn: async () => {
      await apiFetch<unknown>(`/public/quotes/${token}/accept`, { method: 'POST' });
    },
    onSuccess: () => {
      setAcceptError(null);
      setAccepted(true);
    },
    onError: (error) => {
      setAcceptError(
        error instanceof ApiError ? error.message : 'Не удалось отправить согласие. Попробуйте ещё раз.',
      );
    },
  });

  const documentData: QuoteDocumentData | null = useMemo(() => {
    if (!data) return null;
    const totals = computeQuoteTotals(data.items, data.works, data.discount);

    return {
      company: {
        name: data.venueName,
        site: COMPANY_INFO.site,
        phone: data.venuePhone,
        hours: COMPANY_INFO.hours,
        logoUrl: data.venueLogoUrl ?? COMPANY_INFO.logoUrl,
      },
      client: { name: data.client.name, phone: data.client.phone, address: data.client.address ?? undefined },
      items: data.items.map((i) => ({
        name: i.name,
        price: i.price,
        qty: i.qty,
        imageUrl: i.imageUrl ?? null,
        attributes: i.attributes ?? {},
      })),
      works: data.works.map((w) => ({
        code: w.code,
        title: w.title,
        price: w.price,
        qty: w.qty,
        isBase: w.isBase ?? false,
      })),
      discountPercent: data.discount,
      prepaymentPercent: data.prepayment,
      equipmentSubtotal: totals.equipmentSubtotal,
      discountedProducts: totals.discountedProducts,
      installationTotal: totals.installationTotal,
      total: data.total,
      guaranteeEquipmentMonths: data.guarantee,
      guaranteeInstallationMonths: GUARANTEE_INSTALLATION_MONTHS,
      deliveryDays: data.delivery,
      workDays: data.dayWorks,
      // Баннер в снепшот Quote не пишется вовсе (осознанный пробел, см.
      // QuoteDetailPage) — в ссылке его тоже нет.
      banner: null,
      date: new Date(data.createdAt),
    };
  }, [data]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-panel/40">
        <p className="text-sm text-gray-500">Загрузка…</p>
      </div>
    );
  }

  if (isError || !data || !documentData) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-panel/40 px-4">
        <div className="text-center">
          <p className="text-base font-medium text-gray-800">Предложение не найдено</p>
          <p className="mt-2 text-sm text-gray-600">
            Возможно, ссылка неполная или устарела. Попросите менеджера прислать её заново.
          </p>
        </div>
      </div>
    );
  }

  // Согласие могло быть дано и раньше — с другого устройства или до
  // перезагрузки страницы, поэтому смотрим и на сохранённый статус.
  const isAccepted = accepted || data.status === 'ACCEPTED';
  // Менеджер отметил отказ (обычно после разговора) — кнопку согласия не
  // показываем вовсе, сервер её всё равно отклонит.
  const isDeclined = data.status === 'DECLINED';

  return (
    <div className="min-h-screen bg-panel/40">
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <img src={documentData.company.logoUrl} alt="" className="h-7 w-7" />
            <span className="text-base font-semibold text-brand">{data.venueName}</span>
          </div>
          <a href={`tel:${data.venuePhone.replace(/[^\d+]/g, '')}`} className="text-sm font-medium text-brand">
            {data.venuePhone}
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-5">
        <h1 className="text-lg font-semibold text-gray-900">
          Коммерческое предложение для: {data.client.name}
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Итого {data.total} BYN
          {data.managerName ? ` · менеджер ${data.managerName}` : ''}
        </p>

        {isDeclined && (
          <p className="mt-3 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Это предложение больше не актуально. Позвоните менеджеру — он подготовит новое.
          </p>
        )}

        <div className="mt-4">
          {/* Без ограничения по высоте: это самостоятельная страница, а не
              превью в модалке — документ листается вместе со страницей. */}
          <DocumentPreview maxHeightClass="">
            <QuoteDocument data={documentData} />
          </DocumentPreview>
        </div>

        <div className="mt-5 rounded-lg border border-gray-200 bg-white p-4">
          {isDeclined ? (
            <p className="text-sm text-gray-600">
              Свяжитесь с менеджером, чтобы обсудить новое предложение.
            </p>
          ) : isAccepted ? (
            <>
              <p className="text-base font-semibold text-green-700">Спасибо, предложение принято</p>
              <p className="mt-1 text-sm text-gray-600">
                Менеджер уже получил уведомление и свяжется с вами, чтобы согласовать дату монтажа.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-gray-700">
                Всё устраивает? Подтвердите — менеджер сразу получит уведомление и свяжется с вами.
              </p>
              <button
                type="button"
                disabled={accept.isPending}
                onClick={() => accept.mutate()}
                className="mt-3 h-12 w-full rounded-lg bg-green-600 text-sm font-semibold text-white disabled:opacity-60"
              >
                {accept.isPending ? 'Отправляем…' : 'Принимаю предложение'}
              </button>
              {acceptError && <p className="mt-2 text-sm text-red-600">{acceptError}</p>}
            </>
          )}

          <p className="mt-4 border-t border-gray-100 pt-3 text-sm text-gray-700">
            Остались вопросы по предложению?
          </p>
          <a
            href={`tel:${data.venuePhone.replace(/[^\d+]/g, '')}`}
            className="mt-3 flex h-12 items-center justify-center rounded-lg border border-brand text-sm font-semibold text-brand"
          >
            Позвонить {data.venueName}
          </a>
        </div>
      </main>
    </div>
  );
}
