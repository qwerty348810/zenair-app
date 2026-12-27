import type { PromoDiscountType } from '@zenair/shared';

// Готовые шаблоны баннера акции — сознательно не свободный конструктор (см.
// PROGRESS.md, редизайн «Акции»): менеджер выбирает один из трёх, дальше
// подставляются только данные (товар/текст/цифры), раскладка и цвета
// зашиты в PromoDocument/PromoDocumentPdf.
export interface PromoTemplate {
  discountType: PromoDiscountType;
  label: string;
  description: string;
  defaultBadgeText: string;
}

export const PROMO_TEMPLATES: PromoTemplate[] = [
  {
    discountType: 'PERCENT',
    label: '% скидка',
    description: 'Один товар со скидкой в процентах',
    defaultBadgeText: 'Скидка',
  },
  {
    discountType: 'BUNDLE',
    label: 'N+M в подарок',
    description: 'Купите несколько — ещё один в подарок',
    defaultBadgeText: 'Подарок',
  },
  {
    discountType: 'FIXED_PRICE',
    label: 'Фикс. цена',
    description: 'Новая цена на товар',
    defaultBadgeText: 'Цена',
  },
];

export function getPromoTemplate(discountType: PromoDiscountType): PromoTemplate {
  // find всегда успешен — PROMO_TEMPLATES покрывает все значения enum
  // PromoDiscountType, гарантировано типом на входе.
  return PROMO_TEMPLATES.find((t) => t.discountType === discountType)!;
}

// Акцентные цветовые схемы баннера — тот же приём, что BANNERS для КП
// (lib/banners.ts): фиксированный список пресетов прямо в коде, id хранится
// в Promo.colorTheme. bgClassName — фон баннера (PNG/DOM), accentHex — тот
// же цвет для PromoDocumentPdf (@react-pdf/renderer не умеет в CSS-классы).
export interface PromoColorTheme {
  id: string;
  label: string;
  bgClassName: string;
  accentHex: string;
}

export const PROMO_COLOR_THEMES: PromoColorTheme[] = [
  { id: 'blue', label: 'Синяя', bgClassName: 'bg-gradient-to-b from-blue-600 to-blue-500', accentHex: '#2563eb' },
  { id: 'orange', label: 'Оранжевая', bgClassName: 'bg-gradient-to-b from-orange-500 to-amber-400', accentHex: '#f97316' },
  { id: 'green', label: 'Зелёная', bgClassName: 'bg-gradient-to-b from-emerald-600 to-teal-500', accentHex: '#059669' },
  { id: 'red', label: 'Красная', bgClassName: 'bg-gradient-to-b from-rose-600 to-red-500', accentHex: '#e11d48' },
];

export const DEFAULT_COLOR_THEME_ID = PROMO_COLOR_THEMES[0].id;

export function getColorTheme(id: string | null | undefined): PromoColorTheme {
  return PROMO_COLOR_THEMES.find((t) => t.id === id) ?? PROMO_COLOR_THEMES[0];
}
