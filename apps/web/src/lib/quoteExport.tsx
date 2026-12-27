import type { QuoteDocumentData } from './quoteDocumentData';
import type { PromoDocumentData } from './promoDocumentData';
import { getLogoPngDataUrl, getBannerPngDataUrl } from './svgToPng';

// html-to-image и @react-pdf/renderer тяжёлые (canvas/шрифты) — грузим их
// динамическим import() только в момент реального клика по PNG/PDF, а не в
// основной бандл (мобильный клиент, лишний вес ни к чему).

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// File System Access API — на десктопе Windows/macOS/Linux у navigator.share
// с файлами открывается системный шер-шит ОС, а не список мессенджеров:
// в него попадают только приложения, зарегистрированные как Share Target
// (обычно из Store), а не установленные обычным способом Telegram/Viber —
// то есть на десктопе Web Share бесполезен для этой задачи, зато мешает
// (лишний шаг, путаница). Поэтому на десктопе через showSaveFilePicker
// сразу даём пользователю выбрать папку и имя файла, а не гадаем.
//
// На мобильных (Android/iOS) эту же API теперь тоже поддерживают некоторые
// браузеры (Chrome for Android), но там всё наоборот: showSaveFilePicker
// открывает системный файловый менеджер, а не шер-шит с соцсетями/
// мессенджерами — именно там как раз есть Telegram/WhatsApp/VK как
// получатели файла. Поэтому showSaveFilePicker используем только на
// десктопе, определяя мобильное устройство через userAgentData.mobile
// (или UA-регэксп как фоллбэк).
type SaveFilePicker = (options: { suggestedName: string }) => Promise<{
  createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
}>;

function isMobileDevice(): boolean {
  const uaData = (navigator as unknown as { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (uaData && typeof uaData.mobile === 'boolean') return uaData.mobile;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent ?? '');
}

async function saveWithFilePicker(blob: Blob, filename: string): Promise<boolean> {
  if (isMobileDevice()) return false;

  const showSaveFilePicker = (window as unknown as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;
  if (typeof showSaveFilePicker !== 'function') return false;

  try {
    const handle = await showSaveFilePicker({ suggestedName: filename });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    // Пользователь закрыл диалог выбора папки — это не ошибка, просто не
    // сохраняем повторно через обычное скачивание.
    if (!(error instanceof DOMException && error.name === 'AbortError')) {
      downloadBlob(blob, filename);
    }
  }
  return true;
}

// Мобильный Web Share API (Level 2, с файлами) открывает системный шер-шит
// телефона — там уже есть Telegram и Viber как получатели файла, если
// установлены. Если браузер не умеет шарить файлы (canShare вернул false)
// — падаем в обычное скачивание. Если пользователь сам закрыл шер-шит —
// AbortError, ничего не делаем (файл уже сгенерирован, просто не отправлен).
// Любая другая ошибка share() (например, WebKit на iOS теряет "user
// activation" после долгой генерации PDF) — тоже фоллбэк на скачивание,
// чтобы менеджер в любом случае получил файл.
export async function shareOrDownloadBlob(blob: Blob, filename: string, mimeType: string): Promise<void> {
  if (await saveWithFilePicker(blob, filename)) return;

  const file = new File([blob], filename, { type: mimeType });
  const canShareFiles = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

  if (canShareFiles) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
    }
  }

  downloadBlob(blob, filename);
}

function sanitizeForFilename(value: string): string {
  const cleaned = value.trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_');
  return cleaned || 'КП';
}

export function buildQuoteFilename(clientName: string, ext: 'png' | 'pdf'): string {
  const date = new Date().toISOString().slice(0, 10);
  return `КП_${sanitizeForFilename(clientName)}_${date}.${ext}`;
}

export function buildPromoFilename(clientName: string, ext: 'png' | 'pdf'): string {
  const date = new Date().toISOString().slice(0, 10);
  return `Акция_${sanitizeForFilename(clientName)}_${date}.${ext}`;
}

function reportExportError(error: unknown): void {
  console.error('Не удалось сформировать файл КП', error);
  window.alert('Не удалось сформировать файл КП. Попробуйте ещё раз.');
}

// Строят файл (Blob), но НЕ отправляют/скачивают его — вынесены отдельно от
// exportQuotePng/exportQuotePdf, чтобы вызывающий код (HomePage) мог сначала
// дождаться сохранения КП на сервере и построить файл, а вызов
// shareOrDownloadBlob сделать отдельным шагом по свежему клику пользователя.
// Так надо, потому что navigator.share() на Android теряет "user activation"
// через несколько секунд после исходного тапа — если между тапом и share()
// вклинивается ожидание сети (сохранение КП) и рендер PDF/PNG, share тихо
// проваливается в обычное скачивание вместо шер-шита с Telegram/Viber.
export async function buildQuotePngBlob(node: HTMLElement): Promise<Blob> {
  const { toBlob } = await import('html-to-image');
  // width/height задаём явно из offsetWidth/offsetHeight: узел показывается
  // менеджеру уменьшенной копией (DocumentPreview масштабирует обёртку через
  // transform), а в файл он должен попасть в исходном размере. offsetWidth
  // transform родителя не учитывает, в отличие от getBoundingClientRect.
  const blob = await toBlob(node, {
    // Фото различаются параметром url у /api/images/proxy. Без него
    // html-to-image кэширует их как один ресурс и подставляет чужое фото,
    // в том числе из предыдущего экспорта в этой вкладке.
    includeQueryParams: true,
    pixelRatio: 2,
    backgroundColor: '#ffffff',
    width: node.offsetWidth,
    height: node.offsetHeight,
  });
  if (!blob) throw new Error('toBlob вернул пустой результат');
  return blob;
}

export async function buildQuotePdfBlob(data: QuoteDocumentData): Promise<Blob> {
  const [{ pdf }, { QuoteDocumentPdf }, logoDataUrl, bannerDataUrl] = await Promise.all([
    import('@react-pdf/renderer'),
    import('../components/QuoteDocumentPdf'),
    // Логотип заведения (или дефолтный SVG ZenAir) — @react-pdf/renderer
    // вставляет только растровые картинки (см. lib/svgToPng.ts), конвертируем.
    getLogoPngDataUrl(data.company.logoUrl).catch(() => undefined),
    // Баннер-картинка заведения — та же причина, только когда выбран
    // загруженный баннер (kind: 'image'), не готовый пресет.
    data.banner?.kind === 'image' ? getBannerPngDataUrl(data.banner.imageUrl).catch(() => undefined) : Promise.resolve(undefined),
  ]);
  return pdf(<QuoteDocumentPdf data={data} logoDataUrl={logoDataUrl} bannerDataUrl={bannerDataUrl} />).toBlob();
}

// PNG акции строится тем же buildQuotePngBlob(node) — он снимает любой
// переданный DOM-узел, не завязан на КП конкретно. Для PDF нужен отдельный
// компонент (PromoDocumentPdf), поэтому отдельная функция.
export async function buildPromoPdfBlob(data: PromoDocumentData): Promise<Blob> {
  const [{ pdf }, { PromoDocumentPdf }, logoDataUrl] = await Promise.all([
    import('@react-pdf/renderer'),
    import('../components/PromoDocumentPdf'),
    getLogoPngDataUrl(data.company.logoUrl).catch(() => undefined),
  ]);
  return pdf(<PromoDocumentPdf data={data} logoDataUrl={logoDataUrl} />).toBlob();
}

// Собрать и сразу отправить/скачать одним вызовом — используется там, где
// делиться файлом можно сразу по клику (нет предшествующего await сохранения
// на сервере, см. QuoteDetailPage), поэтому риска потерять user activation нет.
export async function exportQuotePng(node: HTMLElement, filename: string): Promise<void> {
  try {
    const blob = await buildQuotePngBlob(node);
    await shareOrDownloadBlob(blob, filename, 'image/png');
  } catch (error) {
    reportExportError(error);
  }
}

export async function exportQuotePdf(data: QuoteDocumentData, filename: string): Promise<void> {
  try {
    const blob = await buildQuotePdfBlob(data);
    await shareOrDownloadBlob(blob, filename, 'application/pdf');
  } catch (error) {
    reportExportError(error);
  }
}
