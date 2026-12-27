import type { Product } from '@zenair/shared';
import type { UsePromoReturn } from '../hooks/usePromo';
import { PROMO_TEMPLATES, PROMO_COLOR_THEMES } from '../lib/promoTemplates';
import { PromoHeroImageField } from './PromoHeroImageField';

interface PromoPanelProps {
  promo: UsePromoReturn;
  products: Product[] | undefined;
  productsLoading: boolean;
  onPickProduct: () => void;
}

const inputClassName = 'w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none';
const labelClassName = 'mb-1 block font-medium text-gray-700';
// Звёздочка у обязательных полей — единственный маркер такого рода в
// приложении (в ClientPanel.tsx для КП отмечены только необязательные, как
// «(необязательно)»); здесь размечены оба. Псевдоэлемент ::after, а не
// дочерний узел — иначе он попал бы в textContent подписи и сломал бы
// getByLabelText('Название акции') и т.п. в HomePage.test.tsx (точное
// совпадение текста подписи).
const requiredLabelClassName = `${labelClassName} after:ml-0.5 after:text-red-500 after:content-['*']`;

// Первый шаг режима «Акция» — выбор одного из трёх готовых шаблонов (см.
// lib/promoTemplates.ts). Осознанно не свободный конструктор (см.
// PROGRESS.md) — после выбора раскладка баннера зафиксирована, менеджер
// меняет только данные ниже.
function TemplatePicker({ promo }: { promo: UsePromoReturn }) {
  return (
    <div className="w-full max-w-md space-y-3">
      <p className="text-sm font-medium text-gray-700">Выберите шаблон акции</p>
      <div className="space-y-2">
        {PROMO_TEMPLATES.map((tpl) => (
          <button
            key={tpl.discountType}
            type="button"
            aria-label={tpl.label}
            onClick={() => promo.setDiscountType(tpl.discountType)}
            className="block w-full rounded-lg border-2 border-gray-200 p-3 text-left hover:border-brand hover:bg-panel"
          >
            <p className="text-sm font-semibold text-gray-900">{tpl.label}</p>
            <p className="text-xs text-gray-500">{tpl.description}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

export function PromoPanel({ promo, products, productsLoading, onPickProduct }: PromoPanelProps) {
  if (!promo.discountType) {
    return <TemplatePicker promo={promo} />;
  }

  return (
    <div className="w-full max-w-md space-y-3">
      <button type="button" onClick={promo.reset} className="text-xs font-medium text-brand hover:underline">
        ← Сменить шаблон
      </button>

      <p className="text-xs text-gray-500">
        Поля со звёздочкой (<span className="text-red-500">*</span>) обязательны для печати, остальные — по желанию.
      </p>

      <span className={requiredLabelClassName}>Товар для акции</span>

      {promo.product ? (
        <div className="flex items-center gap-3 rounded-lg border border-gray-200 p-3">
          {promo.product.imageUrl ? (
            <img src={promo.product.imageUrl} alt="" className="h-16 w-16 flex-shrink-0 rounded object-contain" />
          ) : (
            <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded bg-panel text-[10px] text-gray-600">
              нет фото
            </div>
          )}
          <div className="flex-1">
            <p className="text-sm font-medium text-gray-800">{promo.product.name}</p>
            <p className="text-xs text-gray-500">{promo.product.price} BYN</p>
          </div>
        </div>
      ) : (
        <div className="flex h-24 w-full items-center justify-center rounded-lg border-2 border-dashed border-gray-300 text-sm text-gray-500">
          Товар для акции пока не выбран
        </div>
      )}

      <button
        type="button"
        disabled={productsLoading || !products?.length}
        onClick={onPickProduct}
        className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-50"
      >
        {promo.product ? 'Заменить товар' : 'Выбрать товар'}
      </button>

      <label className="block text-sm">
        <span className={requiredLabelClassName}>Название акции</span>
        <input
          type="text"
          value={promo.title}
          onChange={(e) => promo.setTitle(e.target.value)}
          placeholder="Например, Летняя распродажа"
          className={inputClassName}
        />
      </label>

      <label className="block text-sm">
        <span className={labelClassName}>Короткое описание (необязательно)</span>
        <input
          type="text"
          value={promo.description}
          onChange={(e) => promo.setDescription(e.target.value)}
          placeholder="Например, Создаёт здоровую атмосферу"
          className={inputClassName}
        />
      </label>

      {promo.discountType === 'PERCENT' && (
        <label className="block text-sm">
          <span className={requiredLabelClassName}>Скидка, %</span>
          <input
            type="number"
            min={0}
            max={100}
            value={promo.discountPercent}
            onChange={(e) => promo.setDiscountPercent(Number(e.target.value))}
            className={inputClassName}
          />
        </label>
      )}

      {promo.discountType === 'BUNDLE' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-sm">
            <span className={requiredLabelClassName}>Платит</span>
            <input
              type="number"
              min={1}
              value={promo.bundlePayCount}
              onChange={(e) => promo.setBundlePayCount(Math.max(1, Number(e.target.value)))}
              className={inputClassName}
            />
          </label>
          <label className="block text-sm">
            <span className={requiredLabelClassName}>Бесплатно</span>
            <input
              type="number"
              min={1}
              value={promo.bundleFreeCount}
              onChange={(e) => promo.setBundleFreeCount(Math.max(1, Number(e.target.value)))}
              className={inputClassName}
            />
          </label>
        </div>
      )}

      {promo.discountType === 'FIXED_PRICE' && (
        <label className="block text-sm">
          <span className={requiredLabelClassName}>Новая цена, BYN</span>
          <input
            type="number"
            min={0}
            value={promo.fixedPrice}
            onChange={(e) => promo.setFixedPrice(Math.max(0, Number(e.target.value)))}
            className={inputClassName}
          />
        </label>
      )}

      {promo.product && promo.priceDiscounted > 0 && (
        <div className="rounded-lg border border-gray-200 p-3 text-sm text-gray-700">
          <div className="flex justify-between text-gray-400 line-through">
            <span>Цена</span>
            <span>{promo.priceOriginal} BYN</span>
          </div>
          <div className="flex justify-between font-semibold text-gray-900">
            <span>Со скидкой</span>
            <span>{promo.priceDiscounted} BYN</span>
          </div>
        </div>
      )}

      <label className="block text-sm">
        <span className={labelClassName}>Текст на бейдже (необязательно)</span>
        <input
          type="text"
          value={promo.badgeText}
          onChange={(e) => promo.setBadgeText(e.target.value)}
          placeholder={promo.template?.defaultBadgeText}
          className={inputClassName}
        />
      </label>

      <label className="block text-sm">
        <span className={labelClassName}>Промокод на баннере (необязательно)</span>
        <input
          type="text"
          value={promo.promoCode}
          onChange={(e) => promo.setPromoCode(e.target.value)}
          placeholder="Например, ЛЕТО2026"
          className={inputClassName}
        />
        <span className="mt-1 block text-xs text-gray-500">
          Просто печатается на баннере — нигде в системе не проверяется.
        </span>
      </label>

      <div>
        <span className={`${labelClassName} text-sm`}>Цвет баннера</span>
        <div className="flex gap-2">
          {PROMO_COLOR_THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              aria-label={theme.label}
              aria-pressed={promo.colorTheme === theme.id}
              onClick={() => promo.setColorTheme(theme.id)}
              className={`h-8 w-8 rounded-full border-2 ${
                promo.colorTheme === theme.id ? 'border-gray-800' : 'border-transparent'
              }`}
              style={{ backgroundColor: theme.accentHex }}
            />
          ))}
        </div>
        <span className="mt-1 block text-xs text-gray-500">Используется, если не загружено фото фона ниже.</span>
      </div>

      <PromoHeroImageField value={promo.heroImageUrl} onChange={promo.setHeroImageUrl} />

      <label className="block text-sm">
        <span className={requiredLabelClassName}>Имя заказчика</span>
        <input
          type="text"
          value={promo.clientName}
          onChange={(e) => promo.setClientName(e.target.value)}
          className={inputClassName}
        />
      </label>

      <label className="block text-sm">
        <span className={requiredLabelClassName}>Телефон заказчика</span>
        <input
          type="tel"
          value={promo.clientPhone}
          onChange={(e) => promo.setClientPhone(e.target.value)}
          className={inputClassName}
        />
      </label>

      {!promo.canPrint && promo.product && (
        <p className="text-xs text-gray-500">Для печати заполните название акции, цифры скидки и данные заказчика.</p>
      )}
    </div>
  );
}
