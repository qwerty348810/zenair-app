import {
  venueCreateSchema,
  venueUpdateSchema,
  venueListResponseSchema,
  type Venue,
  type VenueCreateInput,
  type VenueCreateFormValues,
  type VenueUpdateInput,
  type VenueUpdateFormValues,
} from '@zenair/shared';
import { CrudPage } from '../crud/CrudPage';
import type { CrudConfig } from '../crud/types';

// Первый реальный список на движке CrudPage (см. crud/CrudPage.tsx) —
// перенос VenuesPage.tsx из apps/web. Единственная часть формы создания,
// не сводящаяся к обычному текстовому полю, — «Каталог» (скопировать меню
// у существующего заведения или начать с пустого), поэтому она уходит в
// renderExtraCreateFields, а не в fields.
const config: CrudConfig<Venue, VenueCreateFormValues, VenueCreateInput, VenueUpdateFormValues, VenueUpdateInput> = {
  title: 'Заведения',
  queryKey: ['pu', 'venues'],
  listEndpoint: '/admin/venues',
  listResponseSchema: venueListResponseSchema,
  createSchema: venueCreateSchema,
  createEndpoint: '/admin/venues',
  createButtonLabel: 'Новое заведение',
  getRowKey: (v) => v.id,
  columns: [
    { key: 'name', label: 'Название' },
    { key: 'phone', label: 'Телефон' },
    { key: 'address', label: 'Адрес', render: (v) => v.address ?? '—' },
  ],
  fields: [
    { name: 'name', label: 'Название' },
    { name: 'phone', label: 'Телефон' },
    { name: 'address', label: 'Адрес' },
    { name: 'logoUrl', label: 'Логотип', type: 'image' },
    {
      name: 'bannerUrl',
      label: 'Баннер для КП',
      type: 'image',
      imageHint: 'PNG, JPEG или WebP, широкое изображение, например 1200×300 px, до 2 МБ. Необязательно.',
      imagePreviewClassName: 'h-14 w-32',
      imageShape: 'wide',
    },
  ],
  renderExtraCreateFields: (form, venues) => (
    <div>
      <label htmlFor="venue-template" className="block text-sm font-medium text-gray-700">
        Каталог
      </label>
      <select
        id="venue-template"
        className="mt-1 rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
        {...form.register('templateVenueId', { setValueAs: (v) => (v === '' ? undefined : Number(v)) })}
      >
        <option value="">Начать с пустого меню</option>
        {venues?.map((v) => (
          <option key={v.id} value={v.id}>
            Скопировать каталог: {v.name}
          </option>
        ))}
      </select>
    </div>
  ),
  edit: {
    schema: venueUpdateSchema,
    endpoint: (v) => `/admin/venues/${v.id}`,
    getDefaults: (v) => ({
      name: v.name,
      phone: v.phone,
      address: v.address ?? undefined,
      logoUrl: v.logoUrl ?? undefined,
      bannerUrl: v.bannerUrl ?? undefined,
    }),
    fields: [
      { name: 'name', label: 'Название' },
      { name: 'phone', label: 'Телефон' },
      { name: 'address', label: 'Адрес' },
      { name: 'logoUrl', label: 'Логотип', type: 'image' },
      {
        name: 'bannerUrl',
        label: 'Баннер для КП',
        type: 'image',
        imageHint: 'PNG, JPEG или WebP, широкое изображение, например 1200×300 px, до 2 МБ. Необязательно.',
        imagePreviewClassName: 'h-14 w-32',
        imageShape: 'wide',
      },
    ],
  },
};

export default function VenuesPage() {
  return <CrudPage config={config} />;
}
