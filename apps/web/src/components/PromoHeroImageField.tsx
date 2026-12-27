import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { imageUploadResponseSchema } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';

interface PromoHeroImageFieldProps {
  value: string;
  onChange: (url: string) => void;
}

// Загрузка своей фоновой фотографии баннера акции — переиспользует тот же
// POST /api/images/upload, что и загрузка Venue.bannerUrl в apps/pu
// (см. ImageUploadField.tsx там), но своя копия: apps/web и apps/pu — разные
// фронтенд-воркспейсы со своим сборщиком, общий React-компонент между ними
// не шарится. Пусто — баннер рисуется на цветном фоне (см. promoTemplates.ts).
export function PromoHeroImageField({ value, onChange }: PromoHeroImageFieldProps) {
  const { accessToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Сразу сбрасываем value — иначе повторный выбор того же файла (например,
    // после ошибки загрузки) не породит новое событие change.
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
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
    <div className="text-sm">
      <span className="mb-1 block font-medium text-gray-700">Фон баннера (необязательно)</span>
      <div className="flex items-center gap-3">
        <div className="flex h-14 w-24 flex-shrink-0 items-center justify-center overflow-hidden rounded border border-gray-300 bg-gray-50">
          {value ? (
            <img src={value} alt="" className="h-full w-full object-cover" />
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
            data-testid="promo-hero-image-input"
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
          {value && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="ml-2 text-xs font-medium text-gray-500 hover:underline"
            >
              Убрать
            </button>
          )}
          {uploadError && <p className="mt-1 text-sm text-red-600">{uploadError}</p>}
        </div>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        Лайфстайл-фото товара в интерьере, широкое (напр. 1200×1500). Если не загрузить — баннер останется на цветном фоне.
      </p>
    </div>
  );
}
