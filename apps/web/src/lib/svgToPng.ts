// @react-pdf/renderer умеет вставлять только растровые картинки (PNG/JPG),
// а логотип по умолчанию — SVG (см. lib/companyInfo.ts); у заведения
// (Venue.logoUrl) может быть и произвольная растровая картинка. Конвертируем
// в PNG-data-URL прямо в браузере через canvas в момент первой печати PDF и
// кэшируем результат по URL — так за одну вкладку можно напечатать КП для
// разных заведений (разные логотипы), не только для одного захардкоженного.
const cache = new Map<string, Promise<string>>();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Не удалось загрузить изображение: ${src}`));
    img.src = src;
  });
}

async function renderSvgToPngDataUrl(svgUrl: string, size: number): Promise<string> {
  const img = await loadImage(svgUrl);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен');
  ctx.drawImage(img, 0, 0, size, size);
  return canvas.toDataURL('image/png');
}

export function getLogoPngDataUrl(imageUrl: string): Promise<string> {
  let cached = cache.get(imageUrl);
  if (!cached) {
    cached = renderSvgToPngDataUrl(imageUrl, 240);
    cache.set(imageUrl, cached);
  }
  return cached;
}

// Тот же приём, что у логотипа, но без принудительного квадрата — баннер
// заведения (Venue.bannerUrl) широкий, канвас рисуется в его собственных
// пропорциях (naturalWidth/naturalHeight), а не сжимается в квадрат.
async function renderImageToPngDataUrl(imageUrl: string): Promise<string> {
  const img = await loadImage(imageUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен');
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export function getBannerPngDataUrl(imageUrl: string): Promise<string> {
  let cached = cache.get(imageUrl);
  if (!cached) {
    cached = renderImageToPngDataUrl(imageUrl);
    cache.set(imageUrl, cached);
  }
  return cached;
}
