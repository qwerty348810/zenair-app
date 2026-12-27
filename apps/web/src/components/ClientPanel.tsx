import type { ReactNode } from 'react';
import { BANNERS, VENUE_BANNER_ID } from '../lib/banners';

interface ClientPanelProps {
  clientName: string;
  onChangeClientName: (name: string) => void;
  clientPhone: string;
  onChangeClientPhone: (phone: string) => void;
  clientAddress: string;
  onChangeClientAddress: (address: string) => void;
  clientNotes: string;
  onChangeClientNotes: (notes: string) => void;
  discountPercent: number;
  onChangeDiscount: (percent: number) => void;
  prepaymentPercent: number;
  onChangePrepayment: (percent: number) => void;
  deliveryDays: number;
  onChangeDeliveryDays: (days: number) => void;
  workDays: number;
  onChangeWorkDays: (days: number) => void;
  bannerId: string | null;
  onChangeBanner: (id: string | null) => void;
  // Баннер заведения (Venue.bannerUrl, загружается в ПУ, как логотип) —
  // необязательный, показывается только когда заведение его загрузило.
  venueBannerUrl?: string | null;
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

// Панель складывает в себя две разные вещи: кто заказчик и на каких условиях
// продаём. Без заголовков менеджеру негде было догадаться, что скидка и
// сроки живут под кнопкой «Заказчик».
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</h3>
      {children}
    </section>
  );
}

export function ClientPanel({
  clientName,
  onChangeClientName,
  clientPhone,
  onChangeClientPhone,
  clientAddress,
  onChangeClientAddress,
  clientNotes,
  onChangeClientNotes,
  discountPercent,
  onChangeDiscount,
  prepaymentPercent,
  onChangePrepayment,
  deliveryDays,
  onChangeDeliveryDays,
  workDays,
  onChangeWorkDays,
  bannerId,
  onChangeBanner,
  venueBannerUrl,
}: ClientPanelProps) {
  return (
    <div className="space-y-5">
      <Section title="Данные заказчика">
        <div>
          <label htmlFor="client-name" className="block text-sm font-medium text-gray-800">
            Имя заказчика
          </label>
          <input
            id="client-name"
            type="text"
            value={clientName}
            onChange={(e) => onChangeClientName(e.target.value)}
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-brand focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="client-phone" className="block text-sm font-medium text-gray-800">
            Телефон
          </label>
          <input
            id="client-phone"
            type="tel"
            value={clientPhone}
            onChange={(e) => onChangeClientPhone(e.target.value)}
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-brand focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="client-address" className="block text-sm font-medium text-gray-800">
            Адрес (необязательно)
          </label>
          <input
            id="client-address"
            type="text"
            value={clientAddress}
            onChange={(e) => onChangeClientAddress(e.target.value)}
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-brand focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="client-notes" className="block text-sm font-medium text-gray-800">
            Заметка (необязательно, только для сотрудников)
          </label>
          <textarea
            id="client-notes"
            value={clientNotes}
            onChange={(e) => onChangeClientNotes(e.target.value)}
            rows={2}
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-brand focus:outline-none"
          />
          <p className="mt-1 text-xs text-gray-500">
            Не печатается в самом КП — видна только в истории.
          </p>
        </div>
      </Section>

      <Section title="Условия сделки">
        <div className="flex items-center justify-between rounded border border-gray-200 px-3 py-2">
          <label htmlFor="discount-percent" className="text-sm font-medium text-gray-800">
            Скидка на оборудование, %
          </label>
          <input
            id="discount-percent"
            type="number"
            min={0}
            max={100}
            value={discountPercent}
            onChange={(e) => onChangeDiscount(clampPercent(Number(e.target.value)))}
            className="w-16 rounded border border-gray-300 px-2 py-1 text-right text-sm focus:border-brand focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between rounded border border-gray-200 px-3 py-2">
          <label htmlFor="prepayment-percent" className="text-sm font-medium text-gray-800">
            Предоплата, %
          </label>
          <input
            id="prepayment-percent"
            type="number"
            min={0}
            max={100}
            value={prepaymentPercent}
            onChange={(e) => onChangePrepayment(clampPercent(Number(e.target.value)))}
            className="w-16 rounded border border-gray-300 px-2 py-1 text-right text-sm focus:border-brand focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between rounded border border-gray-200 px-3 py-2">
          <label htmlFor="delivery-days" className="text-sm font-medium text-gray-800">
            Срок поставки, раб. дней
          </label>
          <input
            id="delivery-days"
            type="number"
            min={0}
            value={deliveryDays}
            onChange={(e) => onChangeDeliveryDays(Math.max(0, Number(e.target.value)))}
            className="w-16 rounded border border-gray-300 px-2 py-1 text-right text-sm focus:border-brand focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between rounded border border-gray-200 px-3 py-2">
          <label htmlFor="work-days" className="text-sm font-medium text-gray-800">
            Срок работ, дней
          </label>
          <input
            id="work-days"
            type="number"
            min={0}
            value={workDays}
            onChange={(e) => onChangeWorkDays(Math.max(0, Number(e.target.value)))}
            className="w-16 rounded border border-gray-300 px-2 py-1 text-right text-sm focus:border-brand focus:outline-none"
          />
        </div>
      </Section>

      <Section title="Баннер для КП">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={bannerId === null}
            onClick={() => onChangeBanner(null)}
            className={`rounded border px-2 py-3 text-xs font-medium text-gray-600 ${
              bannerId === null
                ? 'border-brand ring-2 ring-brand'
                : 'border-gray-200 hover:bg-panel'
            }`}
          >
            Без баннера
          </button>
          {BANNERS.map((banner) => (
            <button
              key={banner.id}
              type="button"
              aria-pressed={bannerId === banner.id}
              onClick={() => onChangeBanner(banner.id)}
              className={`rounded border p-1 text-xs font-medium text-white ${
                bannerId === banner.id ? 'border-brand ring-2 ring-brand' : 'border-transparent'
              }`}
            >
              <span className={`flex h-10 items-center justify-center rounded ${banner.className}`}>
                {banner.label}
              </span>
            </button>
          ))}
          {venueBannerUrl && (
            <button
              type="button"
              aria-pressed={bannerId === VENUE_BANNER_ID}
              onClick={() => onChangeBanner(VENUE_BANNER_ID)}
              className={`overflow-hidden rounded border p-1 text-xs font-medium ${
                bannerId === VENUE_BANNER_ID
                  ? 'border-brand ring-2 ring-brand'
                  : 'border-transparent'
              }`}
            >
              <span className="flex h-10 items-center justify-center overflow-hidden rounded bg-gray-100">
                <img
                  src={venueBannerUrl}
                  alt="Свой баннер заведения"
                  className="h-full w-full object-cover"
                />
              </span>
            </button>
          )}
        </div>
      </Section>
    </div>
  );
}
