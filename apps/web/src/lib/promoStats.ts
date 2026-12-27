import type { ProductAttributes } from '@zenair/shared';

export interface PromoStat {
  label: string;
  value: string;
}

// Строка характеристик под товаром на баннере акции (см. PromoDocument.tsx/
// PromoDocumentPdf.tsx) — тот же принцип «не свободный конструктор», что и
// у остальной «Акции» (см. promoTemplates.ts): менеджер не выбирает, какие
// атрибуты показать, порядок и набор зашиты здесь. area/noiseInner/wifi —
// то, что чаще всего решает выбор кондиционера (площадь, шум, управление),
// остальное — запасные варианты, если у конкретной модели чего-то из первых
// трёх нет в каталоге (см. реальный пример значений в products/sync.ts).
const STAT_PICKERS: ((attrs: ProductAttributes) => PromoStat | null)[] = [
  (a) => (a.area ? { label: 'Площадь', value: a.area } : null),
  (a) => (a.noiseInner ? { label: 'Шум', value: `${a.noiseInner} дБ` } : null),
  (a) => (a.wifi ? { label: 'Управление', value: 'Wi-Fi' } : null),
  (a) => (a.inverter ? { label: 'Компрессор', value: 'Инвертор' } : null),
  (a) => (a.classEnergy ? { label: 'Класс', value: a.classEnergy } : null),
  (a) => (a.powerKw ? { label: 'Мощность', value: `${a.powerKw} кВт` } : null),
];

const MAX_STATS = 3;

export function pickPromoStats(attributes: ProductAttributes | undefined): PromoStat[] {
  if (!attributes) return [];
  const stats: PromoStat[] = [];
  for (const pick of STAT_PICKERS) {
    if (stats.length >= MAX_STATS) break;
    const stat = pick(attributes);
    if (stat) stats.push(stat);
  }
  return stats;
}
