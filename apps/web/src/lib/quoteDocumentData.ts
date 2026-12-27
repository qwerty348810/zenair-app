import type { ProductAttributes } from '@zenair/shared';
import type { BannerSelection } from './banners';
import type { WorkSnapshot } from './quoteWorks';

export interface QuoteDocumentItem {
  name: string;
  price: number;
  qty: number;
  imageUrl: string | null;
  attributes: ProductAttributes;
}

// Шапка/футер документа — берётся из Venue текущего менеджера (см.
// HomePage.tsx), с фоллбэком на COMPANY_INFO, если venue нет (ADMIN/
// SUPER_ADMIN без привязки к заведению) или поле не заполнено. site/hours
// в Venue не заведены (см. schema.prisma) — остаются общей константой,
// пока не появится реальная необходимость завести их per-venue.
export interface QuoteDocumentCompany {
  name: string;
  site: string;
  phone: string;
  hours: string;
  logoUrl: string;
}

// Данные для печатного документа КП (PNG- и PDF-версии рисуются из одного и
// того же объекта, см. QuoteDocument.tsx / QuoteDocumentPdf.tsx) — локальный
// тип для отображения, не часть API-контракта, поэтому не в packages/shared.
export interface QuoteDocumentData {
  company: QuoteDocumentCompany;
  client: {
    name: string;
    phone: string;
    address?: string;
  };
  items: QuoteDocumentItem[];
  works: WorkSnapshot[];
  discountPercent: number;
  prepaymentPercent: number;
  equipmentSubtotal: number;
  discountedProducts: number;
  installationTotal: number;
  total: number;
  guaranteeEquipmentMonths: number;
  guaranteeInstallationMonths: number;
  deliveryDays: number;
  workDays: number;
  banner: BannerSelection | null;
  date: Date;
}

// Строки характеристик товара для карточки в документе — общая логика для
// HTML- (QuoteDocument) и PDF-версии (QuoteDocumentPdf), чтобы не описывать
// один и тот же набор полей дважды и не разъезжаться в порядке/подписях.
// Не каждый товар в WooCommerce имеет все поля — пустые пропускаем, а не
// показываем "—" (см. ProductAttributes в packages/shared, все поля
// опциональны).
export function getItemAttributeRows(attributes: ProductAttributes): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  // Охлаждение и обогрев — первой парой и в этом порядке, чтобы при вёрстке
  // в двухколоночную сетку (см. QuoteDocument.tsx/QuoteDocumentPdf.tsx) они
  // всегда попадали в одну строку рядом друг с другом, а не расходились по
  // разным строкам.
  if (attributes.powerKw) rows.push({ label: 'Охлаждение, кВт', value: attributes.powerKw });
  if (attributes.powerKwHeat) rows.push({ label: 'Обогрев, кВт', value: attributes.powerKwHeat });
  if (attributes.area) rows.push({ label: 'Площадь', value: attributes.area });
  if (attributes.noiseInner) rows.push({ label: 'Уровень шума, дБ', value: attributes.noiseInner });
  if (attributes.classEnergy) rows.push({ label: 'Класс энергоэффективности', value: attributes.classEnergy });
  if (attributes.minTemp) rows.push({ label: 'Минимум t, °C', value: attributes.minTemp });
  if (attributes.inverter) rows.push({ label: 'Инвертор', value: 'Да' });
  if (attributes.wifi) rows.push({ label: 'Wi-Fi', value: 'Есть' });
  return rows;
}
