import type { ProductAttributes, PromoDiscountType } from '@zenair/shared';

// Данные для печатного документа акции (PNG- и PDF-версии рисуются из
// одного и того же объекта, см. PromoDocument.tsx / PromoDocumentPdf.tsx) —
// локальный тип для отображения, не часть API-контракта, поэтому не в
// packages/shared (тот же приём, что и QuoteDocumentData).
export interface PromoDocumentCompany {
  name: string;
  site: string;
  phone: string;
  hours: string;
  logoUrl: string;
}

export interface PromoDocumentData {
  company: PromoDocumentCompany;
  client: {
    name: string;
    phone: string;
    address?: string;
  };
  product: {
    name: string;
    imageUrl: string | null;
    attributes?: ProductAttributes;
  };
  title: string;
  discountType: PromoDiscountType;
  // Только для PERCENT.
  discountPercent?: number;
  // Только для BUNDLE — «оплачивает N, получает M бесплатно».
  bundlePayCount?: number;
  bundleFreeCount?: number;
  badgeText: string;
  colorTheme: string;
  // Своя фоновая фотография баннера — пусто, значит фон цветной (colorTheme).
  heroImageUrl?: string;
  description?: string;
  promoCode?: string;
  priceOriginal: number;
  priceDiscounted: number;
  date: Date;
}
