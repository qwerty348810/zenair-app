import { forwardRef } from 'react';
import type { QuoteDocumentData } from '../lib/quoteDocumentData';
import { getItemAttributeRows } from '../lib/quoteDocumentData';
import { proxiedImageUrl } from '../lib/imageProxy';

interface QuoteDocumentProps {
  data: QuoteDocumentData;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Печатная версия КП для PNG-экспорта (html-to-image снимает этот DOM-узел
// целиком, см. lib/quoteExport.tsx) — отдельный компонент от экрана
// приложения, чтобы в картинку не попадали меню и панели (см. PLAN.md,
// "Чего не повторяем", пункт 5).
export const QuoteDocument = forwardRef<HTMLDivElement, QuoteDocumentProps>(function QuoteDocument({ data }, ref) {
  return (
    <div ref={ref} style={{ width: 794 }} className="bg-white p-8 text-gray-900">
      <header className="mb-6 flex items-start justify-between border-b-2 border-brand pb-4">
        <div className="flex items-center gap-3">
          <img src={data.company.logoUrl} alt="" className="h-12 w-12" />
          <div>
            <p className="text-2xl font-bold text-brand">{data.company.name}</p>
            <p className="text-xs text-gray-500">{data.company.site}</p>
          </div>
        </div>
        <div className="text-right text-xs text-gray-500">
          <p>Коммерческое предложение</p>
          <p>{formatDate(data.date)}</p>
          <p className="mt-1 font-medium text-gray-700">{data.company.phone}</p>
          <p>{data.company.hours}</p>
        </div>
      </header>

      {data.banner &&
        (data.banner.kind === 'image' ? (
          <img src={data.banner.imageUrl} alt="" className="mb-4 w-full rounded-lg" />
        ) : (
          <div
            className={`mb-4 flex h-16 items-center justify-center rounded-lg px-4 text-center text-base font-semibold text-white ${data.banner.className}`}
          >
            {data.banner.headline}
          </div>
        ))}

      <section className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <p>
          <span className="font-medium">Заказчик:</span> {data.client.name}
        </p>
        <p>
          <span className="font-medium">Телефон:</span> {data.client.phone}
        </p>
        {data.client.address && (
          <p>
            <span className="font-medium">Адрес:</span> {data.client.address}
          </p>
        )}
      </section>

      <section className="mb-4">
        <h2 className="mb-2 text-sm font-semibold text-gray-800">Оборудование</h2>
        <div className="space-y-2">
          {data.items.map((item, i) => {
            const attrRows = getItemAttributeRows(item.attributes);
            const proxiedUrl = proxiedImageUrl(item.imageUrl);
            return (
              <div key={i} className="rounded border border-gray-200 p-3">
                <p className="mb-2 text-sm font-semibold text-gray-900">{item.name}</p>
                <div className="flex gap-3">
                  {proxiedUrl ? (
                    <img src={proxiedUrl} alt="" className="h-20 w-20 flex-shrink-0 rounded object-contain" />
                  ) : (
                    <div className="flex h-20 w-20 flex-shrink-0 items-center justify-center rounded bg-panel text-[10px] text-gray-600">
                      нет фото
                    </div>
                  )}
                  {attrRows.length > 0 && (
                    <div className="grid flex-1 grid-cols-2 gap-x-6 text-xs text-gray-600">
                      {attrRows.map((row) => (
                        <div key={row.label} className="flex items-baseline justify-between gap-2 py-0.5">
                          <span className="text-gray-500">{row.label}</span>
                          <span className="font-medium text-gray-800">{row.value}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="mt-2 flex justify-between border-t border-gray-100 pt-2 text-sm">
                  <span className="text-gray-500">
                    {item.qty} шт. × {item.price} BYN
                  </span>
                  <span className="font-medium">{item.price * item.qty} BYN</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {data.works.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-2 text-sm font-semibold text-gray-800">Монтаж</h2>
          <table className="w-full text-sm">
            <tbody>
              {data.works.map((work) => (
                <tr key={work.code} className="border-b border-gray-100">
                  <td className="py-2">{work.title}</td>
                  <td className="py-2 text-right text-gray-500">
                    {work.isBase ? `Монтаж за единицу x${work.qty}` : `${work.qty} шт.`}
                  </td>
                  <td className="py-2 text-right text-gray-500">{work.price} BYN</td>
                  <td className="py-2 pl-4 text-right font-medium">{work.price * work.qty} BYN</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-sm font-semibold text-gray-900">
            <span>Итого Монтаж</span>
            <span>{data.installationTotal} BYN</span>
          </div>
        </section>
      )}

      <section className="mb-4 ml-auto w-64 space-y-1 text-sm">
        <div className="flex justify-between">
          <span>Цена</span>
          <span>{data.equipmentSubtotal} BYN</span>
        </div>
        {data.discountPercent > 0 && (
          <>
            <div className="flex justify-between text-gray-500">
              <span>Ваша скидка</span>
              <span>{data.discountPercent}%</span>
            </div>
            <div className="flex justify-between">
              <span>Цена со скидкой</span>
              <span>{data.discountedProducts} BYN</span>
            </div>
          </>
        )}
        <div className="flex justify-between">
          <span>Монтаж</span>
          <span>{data.installationTotal} BYN</span>
        </div>
        <div className="mt-1 flex justify-between border-t border-gray-200 pt-1 font-semibold text-gray-900">
          <span>Итого (Оборудование + Монтаж)</span>
          <span>{data.total} BYN</span>
        </div>
        {data.prepaymentPercent > 0 && (
          <div className="flex justify-between text-gray-500">
            <span>Предоплата</span>
            <span>{data.prepaymentPercent}%</span>
          </div>
        )}
      </section>

      <footer className="mt-6 border-t border-gray-200 pt-4 text-xs text-gray-500">
        <p>
          Гарантия на оборудование {data.guaranteeEquipmentMonths} мес., на монтаж {data.guaranteeInstallationMonths} мес.
        </p>
        <p>
          Срок поставки — {data.deliveryDays} раб. дн., срок работ — {data.workDays} дн.
        </p>
        <p>Доставка бесплатно со склада.</p>
        <p className="mt-2 font-medium text-gray-600">
          Благодарим за сотрудничество! Больше предложений на сайте {data.company.site}
        </p>
      </footer>
    </div>
  );
});
