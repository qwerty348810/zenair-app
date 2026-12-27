import { forwardRef } from 'react';
import type { PromoDocumentData } from '../lib/promoDocumentData';
import { proxiedImageUrl } from '../lib/imageProxy';
import { getColorTheme } from '../lib/promoTemplates';
import { pickPromoStats } from '../lib/promoStats';

interface PromoDocumentProps {
  data: PromoDocumentData;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function PromoProductImage({ url, large }: { url: string | null; large?: boolean }) {
  const size = large ? 'h-56 w-56' : 'h-36 w-36';
  return url ? (
    <img src={url} alt="" className={`${size} rounded-2xl bg-white/90 object-contain p-3 shadow-lg`} />
  ) : (
    <div className={`${size} flex items-center justify-center rounded-2xl bg-white/20 text-xs text-white`}>
      нет фото
    </div>
  );
}

// Строка характеристик под товаром (площадь/шум/Wi-Fi и т.п., см.
// lib/promoStats.ts) — общая для обоих вариантов фона (фото/цвет).
function PromoStatsRow({ stats }: { stats: { label: string; value: string }[] }) {
  if (stats.length === 0) return null;
  return (
    <div className="mt-6 flex items-center justify-center gap-6">
      {stats.map((stat) => (
        <div key={stat.label} className="text-center">
          <p className="text-xl font-extrabold leading-tight">{stat.value}</p>
          <p className="text-xs font-medium uppercase tracking-wide text-white/70">{stat.label}</p>
        </div>
      ))}
    </div>
  );
}

// Плашка с промокодом — просто текст для показа клиенту, нигде не
// проверяется и не применяется автоматически (см. Promo.promoCode).
function PromoCodeBadge({ code }: { code: string }) {
  return (
    <div className="mt-6 flex justify-center">
      <span className="rounded-full border-2 border-dashed border-white/70 px-5 py-2 text-sm font-bold tracking-wide text-white">
        Промокод: {code}
      </span>
    </div>
  );
}

// Печатный/шаринговый вариант акции (html-to-image снимает этот DOM-узел
// целиком, см. lib/quoteExport.tsx). Три готовых шаблона (PERCENT/BUNDLE/
// FIXED_PRICE, см. lib/promoTemplates.ts) — один компонент с условными
// блоками по data.discountType, а не три файла: общая шапка/подвал/цветной
// фон не дублируются, различается только заголовок и раскладка фото.
export const PromoDocument = forwardRef<HTMLDivElement, PromoDocumentProps>(function PromoDocument({ data }, ref) {
  const theme = getColorTheme(data.colorTheme);
  const proxiedUrl = proxiedImageUrl(data.product.imageUrl);
  // heroImageUrl — свой файл с /api/images/upload (тот же домен, что и это
  // приложение), в отличие от product.imageUrl (чужой домен zenair.by,
  // синкнутый из WooCommerce) прокси не нужен — cross-origin tainting не
  // грозит, а /api/images/proxy и не смог бы отдать относительный путь.
  const heroUrl = data.heroImageUrl ?? null;
  const stats = pickPromoStats(data.product.attributes);

  const headline =
    data.discountType === 'PERCENT'
      ? `-${data.discountPercent}%`
      : data.discountType === 'BUNDLE'
        ? `${data.bundlePayCount}+${data.bundleFreeCount}`
        : `${data.priceDiscounted} BYN`;

  return (
    <div ref={ref} style={{ width: 794 }} className="overflow-hidden bg-white text-gray-900">
      <header className="flex items-center justify-between px-8 pb-4 pt-6">
        <div className="flex items-center gap-3">
          <img src={data.company.logoUrl} alt="" className="h-10 w-10" />
          <p className="text-xl font-bold text-gray-900">{data.company.name}</p>
        </div>
        <p className="text-xs text-gray-500">{formatDate(data.date)}</p>
      </header>

      {/* Фото-фон (heroImageUrl) заменяет только цветной градиент — сам
          товар (белое фото на прозрачном/белом фоне из каталога) всё равно
          рисуется поверх как плавающая карточка, ровно как на референсах
          (кондиционер-вырезка на фото интерьера), а не полагается на то,
          что фон сам по себе показывает нужную модель. */}
      <section
        className={`relative overflow-hidden px-8 pb-10 pt-8 text-center text-white ${
          heroUrl ? 'min-h-[560px]' : theme.bgClassName
        }`}
      >
        {heroUrl && (
          <>
            <img src={heroUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/40" />
          </>
        )}

        <div className="relative">
          <span
            className="absolute right-0 top-0 rotate-12 rounded-full bg-white px-4 py-2 text-sm font-bold shadow-lg"
            style={{ color: theme.accentHex }}
          >
            {data.badgeText}
          </span>

          <p className="text-6xl font-extrabold leading-none">{headline}</p>
          <p className="mt-3 text-lg font-medium">{data.title}</p>
          {data.description && <p className="mt-1 text-sm text-white/80">{data.description}</p>}

          <div className="mt-8 flex items-center justify-center gap-6">
            {data.discountType === 'BUNDLE' ? (
              <>
                <PromoProductImage url={proxiedUrl} />
                <span className="text-5xl font-bold">+</span>
                <PromoProductImage url={proxiedUrl} />
              </>
            ) : (
              <PromoProductImage url={proxiedUrl} large />
            )}
          </div>

          <p className="mt-6 text-base font-semibold">{data.product.name}</p>
          <div className="mt-2 flex items-center justify-center gap-3">
            <span className="text-base text-white/70 line-through">{data.priceOriginal} BYN</span>
            <span className="text-2xl font-bold">{data.priceDiscounted} BYN</span>
          </div>

          <PromoStatsRow stats={stats} />
          {data.promoCode && <PromoCodeBadge code={data.promoCode} />}
        </div>
      </section>

      <section className="flex flex-wrap gap-x-6 gap-y-1 px-8 py-4 text-sm">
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

      <footer className="border-t border-gray-100 px-8 py-4 text-xs text-gray-500">
        <p className="font-medium text-gray-600">
          {data.company.site} · {data.company.phone} · {data.company.hours}
        </p>
      </footer>
    </div>
  );
});
