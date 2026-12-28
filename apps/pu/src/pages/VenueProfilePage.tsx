import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { venueUpdateSchema, venueSchema, type Venue, type VenueUpdateInput, type VenueUpdateFormValues } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';
import { ImageUploadField } from '../components/ImageUploadField';

function useVenue() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['venue'],
    queryFn: async (): Promise<Venue> => {
      const data = await apiFetch<unknown>('/venue', { accessToken: accessToken ?? undefined });
      return venueSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

// Часть с управлением заведением (см. ARCHITECTURE.md) — в отличие от
// ADMIN-only раздела «Заведения» здесь ровно одно заведение (своё), без
// списка и id в URL: бэк сам берёт его из req.manager.venueId. Это первая
// страница, перенесённая из apps/web в apps/pu (см. PROGRESS.md) — синглтон-
// форма, поэтому не завязана на CrudPage (тот рассчитан на списки).
export default function VenueProfilePage() {
  const { data: venue, isLoading, isError } = useVenue();

  if (isLoading) {
    return <p className="text-sm text-gray-500">Загрузка…</p>;
  }

  if (isError || !venue) {
    return <p className="text-sm text-red-600">Не удалось загрузить заведение</p>;
  }

  return <VenueProfileForm venue={venue} />;
}

function VenueProfileForm({ venue }: { venue: Venue }) {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<VenueUpdateFormValues, unknown, VenueUpdateInput>({
    resolver: zodResolver(venueUpdateSchema),
    defaultValues: {
      name: venue.name,
      phone: venue.phone,
      address: venue.address ?? undefined,
      logoUrl: venue.logoUrl ?? undefined,
      bannerUrl: venue.bannerUrl ?? undefined,
    },
  });

  const logoUrl = watch('logoUrl');
  const bannerUrl = watch('bannerUrl');

  // Поля формы синхронизируем с ответом сервера после сохранения (venue —
  // новый объект по queryKey ['venue'], defaultValues из useForm сами не обновятся).
  useEffect(() => {
    reset({
      name: venue.name,
      phone: venue.phone,
      address: venue.address ?? undefined,
      logoUrl: venue.logoUrl ?? undefined,
      bannerUrl: venue.bannerUrl ?? undefined,
    });
  }, [venue, reset]);

  const updateVenue = useMutation({
    mutationFn: async (input: VenueUpdateInput): Promise<Venue> => {
      const data = await apiFetch<unknown>('/venue', {
        method: 'PATCH',
        body: JSON.stringify(input),
        accessToken: accessToken ?? undefined,
      });
      return venueSchema.parse(data);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['venue'], updated);
      setSaved(true);
    },
  });

  const onSubmit = handleSubmit(async (input) => {
    setFormError(null);
    setSaved(false);
    try {
      await updateVenue.mutateAsync(input);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Не удалось сохранить');
    }
  });

  return (
    <div className="max-w-2xl space-y-6">
      <section className="rounded-lg border border-gray-200 p-4">
        <h2 className="mb-3 text-sm font-semibold text-gray-800">Моё заведение</h2>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <div>
            <label htmlFor="venue-name" className="block text-sm font-medium text-gray-700">
              Название
            </label>
            <input
              id="venue-name"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('name')}
            />
            {errors.name && <p className="mt-1 text-sm text-red-600">{errors.name.message}</p>}
          </div>

          <div>
            <label htmlFor="venue-phone" className="block text-sm font-medium text-gray-700">
              Телефон
            </label>
            <input
              id="venue-phone"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('phone')}
            />
            {errors.phone && <p className="mt-1 text-sm text-red-600">{errors.phone.message}</p>}
          </div>

          <div>
            <label htmlFor="venue-address" className="block text-sm font-medium text-gray-700">
              Адрес
            </label>
            <input
              id="venue-address"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('address')}
            />
          </div>

          <ImageUploadField
            label="Логотип"
            value={logoUrl}
            onChange={(url) => setValue('logoUrl', url, { shouldDirty: true })}
            fileInputTestId="logo-file-input"
          />
          <input type="hidden" {...register('logoUrl')} />

          <ImageUploadField
            label="Баннер для КП"
            value={bannerUrl}
            onChange={(url) => setValue('bannerUrl', url, { shouldDirty: true })}
            fileInputTestId="banner-file-input"
            hint="PNG, JPEG или WebP, широкое изображение, например 1200×300 px, до 2 МБ. Необязательно — добавится как ещё один вариант рядом с готовыми баннерами при печати КП."
            previewClassName="h-14 w-32"
            expectedShape="wide"
          />
          <input type="hidden" {...register('bannerUrl')} />

          {formError && <p className="text-sm text-red-600">{formError}</p>}
          {saved && !formError && <p className="text-sm text-green-600">Сохранено</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
          >
            Сохранить
          </button>
        </form>
      </section>
    </div>
  );
}
