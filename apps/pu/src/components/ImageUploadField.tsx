import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { imageUploadResponseSchema } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';

interface ImageUploadFieldProps {
  label: string;
  value: string | null | undefined;
  onChange: (url: string) => void;
  // Уникален для теста — на одной странице может быть два экземпляра сразу
  // (форма создания + строка инлайн-редактирования в CrudPage), одинаковый
  // data-testid не даст их различить в screen.getByTestId.
  fileInputTestId?: string;
  // Логотип квадратный, баннер — широкий (см. Venue.bannerUrl) — подсказка
  // и форма превью отличаются, остальное поведение общее.
  hint?: string;
  previewClassName?: string;
  // 'square' (лого) или 'wide' (баннер) — какую форму картинки ждут места
  // показа (CompanyHeader/QuoteDocument рисуют без сохранения пропорций,
  // см. PROGRESS.md). Определяет проверку пропорций после выбора файла.
  expectedShape?: 'square' | 'wide';
}

// Не строгая пропорция 1:1 или ровно как в подсказке — просто грубая
// проверка «не перепутали ли явно другую форму картинки» (типичный кейс —
// вертикальный скриншот с телефона вместо лого/баннера, см. PROGRESS.md).
function checkShapeWarning(width: number, height: number, shape: 'square' | 'wide'): string | null {
  const ratio = width / height;
  if (shape === 'square') {
    if (ratio < 0.75 || ratio > 1.33) {
      return 'Изображение не квадратное — при показе оно будет обрезано или растянуто и может выглядеть нечитаемо.';
    }
  } else if (ratio < 2) {
    return 'Изображение недостаточно широкое — при показе оно будет растянуто или обрезано и может выглядеть нечитаемо.';
  }
  return null;
}

function getImageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось прочитать изображение'));
    };
    img.src = url;
  });
}

// Общий виджет «картинка вместо текстового URL» — сначала появился в
// VenueProfilePage (self-service «Моё заведение»), затем понадобился
// один в один в CrudPage (служебная «Заведения», см. crud/types.ts
// CrudField.type === 'image') для того же самого Venue.logoUrl. Вынесен
// сюда, а не продублирован, чтобы подсказка/лимиты/поведение не могли
// разъехаться между двумя местами ПУ, где редактируется одно и то же поле.
export function ImageUploadField({
  label,
  value,
  onChange,
  fileInputTestId,
  hint = 'PNG, JPEG или WebP, квадратное изображение от 200×200 px, до 2 МБ',
  previewClassName = 'h-14 w-14',
  expectedShape = 'square',
}: ImageUploadFieldProps) {
  const { accessToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [shapeWarning, setShapeWarning] = useState<string | null>(null);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Сразу сбрасываем value — иначе повторный выбор того же файла (например,
    // после ошибки загрузки) не породит новое событие change.
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    setShapeWarning(null);
    try {
      const { width, height } = await getImageSize(file);
      setShapeWarning(checkShapeWarning(width, height, expectedShape));
    } catch {
      // Не смогли прочитать размеры — не блокируем загрузку из-за этого,
      // предупреждение просто не покажется.
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const data = await apiFetch<unknown>('/images/upload', {
        method: 'POST',
        body: formData,
        accessToken: accessToken ?? undefined,
      });
      const { url } = imageUploadResponseSchema.parse(data);
      onChange(url);
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : 'Не удалось загрузить файл');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <span className="block text-sm font-medium text-gray-700">{label}</span>
      <div className="mt-1 flex items-center gap-3">
        {/* Превью/заглушка — до загрузки просто иконка-картинка в рамке,
            чтобы место под лого было видно сразу, а не пустовало. */}
        <div className={`flex flex-shrink-0 items-center justify-center overflow-hidden rounded border border-gray-300 bg-gray-50 ${previewClassName}`}>
          {value ? (
            <img src={value} alt={label} className="h-full w-full object-contain" />
          ) : (
            <svg viewBox="0 0 24 24" className="h-6 w-6 text-gray-300" fill="none" stroke="currentColor" strokeWidth={1.5}>
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="9" cy="9" r="1.5" fill="currentColor" stroke="none" />
              <path d="M21 15l-5-5-9 9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </div>
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            data-testid={fileInputTestId ?? 'image-upload-input'}
            className="hidden"
            onChange={handleFileChange}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          >
            {uploading ? 'Загрузка…' : value ? 'Заменить' : 'Загрузить'}
          </button>
          {uploadError && <p className="mt-1 text-sm text-red-600">{uploadError}</p>}
        </div>
      </div>
      {shapeWarning && <p className="mt-1 text-xs text-amber-600">{shapeWarning}</p>}
      <p className="mt-1 text-xs text-gray-500">{hint}</p>
    </div>
  );
}
