import { DEFAULT_COMPANY } from '@zenair/shared';
import zenairLogoUrl from '../assets/zenair-logo.svg';

// Данные компании для шапки печатного КП — сняты вручную с zenair.by
// (главная страница, шапка/футер) 2026-08-02. Логотип — тот же SVG, что и на
// сайте, скачан и лежит статикой в бандле (../assets/zenair-logo.svg), а не
// подгружается с zenair.by на лету: так не зависим от CORS/доступности
// стороннего сайта в момент печати КП, и картинка гарантированно
// same-origin для html-to-image (см. lib/imageProxy.ts — та же причина, по
// которой фото товаров идут через прокси, а не напрямую).
// name/phone — из packages/shared (DEFAULT_COMPANY), это тот же фоллбэк, что
// бэк подставляет в снепшот Quote для ADMIN/SUPER_ADMIN без Venue (см.
// apps/api/src/quotes/router.ts) — один источник правды, чтобы не разъехались.
export const COMPANY_INFO = {
  name: DEFAULT_COMPANY.name,
  site: 'zenair.by',
  phone: DEFAULT_COMPANY.phone,
  hours: 'Пн–Вс 9:00–19:00',
  logoUrl: zenairLogoUrl,
};
