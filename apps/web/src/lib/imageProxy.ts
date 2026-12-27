// Фото товаров синкаются с чужого домена (zenair.by, см. products/sync.ts на
// бэке) — для PNG/PDF-экспорта КП их нужно тянуть через свой прокси
// (apps/api/src/images/router.ts), иначе html-to-image ловит canvas tainted
// by cross-origin data и либо теряет картинку, либо падает целиком.
export function proxiedImageUrl(url: string | null): string | null {
  if (!url) return null;
  return `/api/images/proxy?url=${encodeURIComponent(url)}`;
}
