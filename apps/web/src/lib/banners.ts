// Баннеры для КП — Этап 5. Открытый вопрос PLAN.md ("где хранятся картинки,
// кто их заводит") решён на этом этапе так: без БД и загрузки файлов,
// фиксированный набор пресетов прямо в коде (фон — CSS-градиент, не растровая
// картинка). Менеджер выбирает один из списка в правой панели "Заказчик".
//
// Позже (см. Venue.bannerUrl) добавился второй вид — картинка, загруженная
// заведением в ПУ (как логотип). Один и тот же выбор (bannerId в HomePage),
// но разное отображение — kind различает пресет (цвет+текст) от картинки.
export interface PresetBanner {
  kind: 'preset';
  id: string;
  label: string;
  className: string;
  headline: string;
}

// id фиксирован — единственный слот на заведение (Venue.bannerUrl), в
// отличие от пресетов ниже не нужен список с разными id.
export const VENUE_BANNER_ID = 'venue-banner';

export interface ImageBanner {
  kind: 'image';
  id: typeof VENUE_BANNER_ID;
  label: string;
  imageUrl: string;
}

export type BannerSelection = PresetBanner | ImageBanner;

export const BANNERS: PresetBanner[] = [
  {
    kind: 'preset',
    id: 'season-sale',
    label: 'Скидка сезона',
    className: 'bg-gradient-to-r from-blue-500 to-cyan-400',
    headline: 'Скидка сезона на монтаж кондиционеров',
  },
  {
    kind: 'preset',
    id: 'warranty',
    label: 'Гарантия',
    className: 'bg-gradient-to-r from-emerald-500 to-teal-400',
    headline: 'Официальная гарантия на оборудование и монтаж',
  },
  {
    kind: 'preset',
    id: 'fast-install',
    label: 'Быстрый монтаж',
    className: 'bg-gradient-to-r from-orange-500 to-amber-400',
    headline: 'Монтаж за 1 день от бригады ZenAir',
  },
];
