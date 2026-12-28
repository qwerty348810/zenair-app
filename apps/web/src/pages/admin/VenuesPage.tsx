import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  venueCreateSchema,
  venueUpdateSchema,
  venueListResponseSchema,
  venueSchema,
  type Venue,
  type VenueCreateInput,
  type VenueCreateFormValues,
  type VenueUpdateInput,
  type VenueUpdateFormValues,
} from '@zenair/shared';
import { useAuth } from '../../auth/AuthContext';
import { apiFetch, ApiError } from '../../lib/api';

function useVenues() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['admin', 'venues'],
    queryFn: async (): Promise<Venue[]> => {
      const data = await apiFetch<unknown>('/admin/venues', { accessToken: accessToken ?? undefined });
      return venueListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

export default function VenuesPage() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const { data: venues, isLoading } = useVenues();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<VenueCreateFormValues, unknown, VenueCreateInput>({ resolver: zodResolver(venueCreateSchema) });

  const createVenue = useMutation({
    mutationFn: async (input: VenueCreateInput): Promise<Venue> => {
      const data = await apiFetch<unknown>('/admin/venues', {
        method: 'POST',
        body: JSON.stringify(input),
        accessToken: accessToken ?? undefined,
      });
      return venueSchema.parse(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'venues'] });
      reset();
    },
  });

  const onSubmit = handleSubmit(async (input) => {
    setFormError(null);
    try {
      await createVenue.mutateAsync(input);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Не удалось создать заведение');
    }
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="rounded-lg border border-gray-200 p-4">
        <h2 className="mb-3 text-sm font-semibold text-gray-800">Новое заведение</h2>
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

          <div>
            <label htmlFor="venue-logo" className="block text-sm font-medium text-gray-700">
              Ссылка на логотип
            </label>
            <input
              id="venue-logo"
              placeholder="https://…"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('logoUrl')}
            />
          </div>

          <div>
            <label htmlFor="venue-template" className="block text-sm font-medium text-gray-700">
              Каталог
            </label>
            <select
              id="venue-template"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('templateVenueId', { setValueAs: (v) => (v === '' ? undefined : Number(v)) })}
            >
              <option value="">Начать с пустого меню</option>
              {venues?.map((v) => (
                <option key={v.id} value={v.id}>
                  Скопировать каталог: {v.name}
                </option>
              ))}
            </select>
          </div>

          {formError && <p className="text-sm text-red-600">{formError}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
          >
            Создать заведение
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-gray-800">Заведения</h2>
        {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
        <ul className="space-y-2">
          {venues?.map((venue) => (
            <VenueRow key={venue.id} venue={venue} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function VenueRow({ venue }: { venue: Venue }) {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<VenueUpdateFormValues, unknown, VenueUpdateInput>({
    resolver: zodResolver(venueUpdateSchema),
    defaultValues: { name: venue.name, phone: venue.phone, address: venue.address ?? undefined, logoUrl: venue.logoUrl ?? undefined },
  });

  const updateVenue = useMutation({
    mutationFn: async (input: VenueUpdateInput): Promise<Venue> => {
      const data = await apiFetch<unknown>(`/admin/venues/${venue.id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
        accessToken: accessToken ?? undefined,
      });
      return venueSchema.parse(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'venues'] });
      setEditing(false);
    },
  });

  const onSubmit = handleSubmit(async (input) => {
    setFormError(null);
    try {
      await updateVenue.mutateAsync(input);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Не удалось сохранить');
    }
  });

  if (!editing) {
    return (
      <li className="rounded border border-gray-200 p-3 text-sm">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-medium text-gray-900">{venue.name}</p>
            <p className="text-gray-500">{venue.phone}</p>
            {venue.address && <p className="text-gray-500">{venue.address}</p>}
          </div>
          <button type="button" onClick={() => setEditing(true)} className="text-sm font-medium text-brand hover:underline">
            Изменить
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="rounded border border-gray-200 p-3 text-sm">
      <form onSubmit={onSubmit} noValidate className="space-y-2">
        <input className="w-full rounded border border-gray-300 px-2 py-1" {...register('name')} />
        <input className="w-full rounded border border-gray-300 px-2 py-1" {...register('phone')} />
        <input className="w-full rounded border border-gray-300 px-2 py-1" placeholder="Адрес" {...register('address')} />
        <input className="w-full rounded border border-gray-300 px-2 py-1" placeholder="Ссылка на логотип" {...register('logoUrl')} />
        {formError && <p className="text-sm text-red-600">{formError}</p>}
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
          >
            Сохранить
          </button>
          <button type="button" onClick={() => setEditing(false)} className="rounded px-3 py-1.5 text-sm text-gray-600 hover:bg-panel">
            Отмена
          </button>
        </div>
      </form>
    </li>
  );
}
