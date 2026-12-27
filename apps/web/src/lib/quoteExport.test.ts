import { describe, it, expect, vi, afterEach } from 'vitest';
import { shareOrDownloadBlob } from './quoteExport';

// jsdom не реализует Web Share API и URL.createObjectURL — навешиваем/убираем
// их руками под каждый сценарий. Скачивание (downloadBlob) не мокаем как
// модуль (внутренний вызов из shareOrDownloadBlob не пройдёт через мок
// из-за ESM-замыканий) — вместо этого следим за URL.createObjectURL, которым
// оно пользуется.
function stubCreateObjectURL() {
  const createObjectURL = vi.fn(() => 'blob:fake');
  (URL as unknown as { createObjectURL: typeof createObjectURL }).createObjectURL = createObjectURL;
  (URL as unknown as { revokeObjectURL: (url: string) => void }).revokeObjectURL = vi.fn();
  // jsdom пытается по-настоящему перейти по href при a.click() — глушим,
  // иначе тест шумит в stderr асинхронным "Not implemented: navigation".
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  return createObjectURL;
}

describe('shareOrDownloadBlob', () => {
  const blob = new Blob(['контент'], { type: 'application/pdf' });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (URL as { createObjectURL?: unknown }).createObjectURL;
    delete (URL as { revokeObjectURL?: unknown }).revokeObjectURL;
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  });

  it('на десктопе (есть showSaveFilePicker) сохраняет через диалог "Сохранить как", не трогая navigator.share', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);
    const createWritable = vi.fn().mockResolvedValue({ write, close });
    const showSaveFilePicker = vi.fn().mockResolvedValue({ createWritable });
    (window as unknown as { showSaveFilePicker: typeof showSaveFilePicker }).showSaveFilePicker = showSaveFilePicker;
    const share = vi.fn();
    vi.stubGlobal('navigator', { canShare: () => true, share });
    const createObjectURL = stubCreateObjectURL();

    await shareOrDownloadBlob(blob, 'КП.pdf', 'application/pdf');

    expect(showSaveFilePicker).toHaveBeenCalledWith({ suggestedName: 'КП.pdf' });
    expect(write).toHaveBeenCalledWith(blob);
    expect(share).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('на мобильном (userAgentData.mobile) не трогает showSaveFilePicker, даже если он есть — сразу шер-шит', async () => {
    const showSaveFilePicker = vi.fn();
    (window as unknown as { showSaveFilePicker: typeof showSaveFilePicker }).showSaveFilePicker = showSaveFilePicker;
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { canShare: () => true, share, userAgentData: { mobile: true } });
    const createObjectURL = stubCreateObjectURL();

    await shareOrDownloadBlob(blob, 'КП.pdf', 'application/pdf');

    expect(showSaveFilePicker).not.toHaveBeenCalled();
    expect(share).toHaveBeenCalledWith({ files: [expect.any(File)] });
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('на мобильном по UA (Android, без userAgentData) тоже не трогает showSaveFilePicker', async () => {
    const showSaveFilePicker = vi.fn();
    (window as unknown as { showSaveFilePicker: typeof showSaveFilePicker }).showSaveFilePicker = showSaveFilePicker;
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', {
      canShare: () => true,
      share,
      userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',
    });
    const createObjectURL = stubCreateObjectURL();

    await shareOrDownloadBlob(blob, 'КП.pdf', 'application/pdf');

    expect(showSaveFilePicker).not.toHaveBeenCalled();
    expect(share).toHaveBeenCalledWith({ files: [expect.any(File)] });
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('пользователь закрыл диалог "Сохранить как" (AbortError) — не скачивает файл повторно', async () => {
    const showSaveFilePicker = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'));
    (window as unknown as { showSaveFilePicker: typeof showSaveFilePicker }).showSaveFilePicker = showSaveFilePicker;
    const createObjectURL = stubCreateObjectURL();

    await shareOrDownloadBlob(blob, 'КП.pdf', 'application/pdf');

    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('showSaveFilePicker падает по другой причине — фоллбэк на обычное скачивание', async () => {
    const showSaveFilePicker = vi.fn().mockRejectedValue(new Error('boom'));
    (window as unknown as { showSaveFilePicker: typeof showSaveFilePicker }).showSaveFilePicker = showSaveFilePicker;
    const createObjectURL = stubCreateObjectURL();

    await shareOrDownloadBlob(blob, 'КП.pdf', 'application/pdf');

    expect(createObjectURL).toHaveBeenCalledWith(blob);
  });

  it('делится файлом через navigator.share, когда canShare({files}) === true, и не скачивает', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { canShare: () => true, share });
    const createObjectURL = stubCreateObjectURL();

    await shareOrDownloadBlob(blob, 'КП.pdf', 'application/pdf');

    expect(share).toHaveBeenCalledWith({ files: [expect.any(File)] });
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('падает в скачивание, если canShare недоступен (десктоп без поддержки файлов)', async () => {
    vi.stubGlobal('navigator', {});
    const createObjectURL = stubCreateObjectURL();

    await shareOrDownloadBlob(blob, 'КП.pdf', 'application/pdf');

    expect(createObjectURL).toHaveBeenCalledWith(blob);
  });

  it('падает в скачивание, если canShare({files}) === false', async () => {
    vi.stubGlobal('navigator', { canShare: () => false, share: vi.fn() });
    const createObjectURL = stubCreateObjectURL();

    await shareOrDownloadBlob(blob, 'КП.pdf', 'application/pdf');

    expect(createObjectURL).toHaveBeenCalledWith(blob);
  });

  it('пользователь закрыл шер-шит (AbortError) — не скачивает файл повторно', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'));
    vi.stubGlobal('navigator', { canShare: () => true, share });
    const createObjectURL = stubCreateObjectURL();

    await shareOrDownloadBlob(blob, 'КП.pdf', 'application/pdf');

    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('share() падает по другой причине (например, потерян user activation) — фоллбэк на скачивание', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('not allowed', 'NotAllowedError'));
    vi.stubGlobal('navigator', { canShare: () => true, share });
    const createObjectURL = stubCreateObjectURL();

    await shareOrDownloadBlob(blob, 'КП.pdf', 'application/pdf');

    expect(createObjectURL).toHaveBeenCalledWith(blob);
  });
});
