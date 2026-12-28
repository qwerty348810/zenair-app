import {
  installationWorkCreateSchema,
  installationWorkUpdateSchema,
  installationWorkListResponseSchema,
  type InstallationWork,
  type InstallationWorkCreateInput,
  type InstallationWorkCreateFormValues,
  type InstallationWorkUpdateInput,
  type InstallationWorkUpdateFormValues,
} from '@zenair/shared';
import { CrudPage } from '../crud/CrudPage';
import type { CrudConfig } from '../crud/types';

// Перенос InstallationWorksPage.tsx из apps/web на движок CrudPage. Список
// читаем с публичного /installation-works (тот же эндпоинт, что и в
// основном приложении при построении КП) — create/edit/delete идут через
// /admin/installation-works. Базовую строку («Монтаж оборудования»,
// isBase) нельзя удалить — canDelete это учитывает, как раньше в WorkRow.
const config: CrudConfig<
  InstallationWork,
  InstallationWorkCreateFormValues,
  InstallationWorkCreateInput,
  InstallationWorkUpdateFormValues,
  InstallationWorkUpdateInput
> = {
  title: 'Работы',
  queryKey: ['pu', 'installation-works'],
  listEndpoint: '/installation-works',
  listResponseSchema: installationWorkListResponseSchema,
  createSchema: installationWorkCreateSchema,
  createEndpoint: '/admin/installation-works',
  createButtonLabel: 'Новая работа',
  getRowKey: (w) => w.id,
  columns: [
    { key: 'title', label: 'Название', render: (w) => (w.isBase ? `${w.title} (базовая)` : w.title) },
    { key: 'code', label: 'Код' },
    { key: 'defaultPrice', label: 'Цена по умолчанию' },
    { key: 'sortOrder', label: 'Порядок' },
  ],
  fields: [
    { name: 'code', label: 'Код' },
    { name: 'title', label: 'Название' },
    { name: 'defaultPrice', label: 'Цена по умолчанию', type: 'number' },
    { name: 'sortOrder', label: 'Порядок', type: 'number' },
  ],
  edit: {
    schema: installationWorkUpdateSchema,
    endpoint: (w) => `/admin/installation-works/${w.id}`,
    getDefaults: (w) => ({ title: w.title, defaultPrice: w.defaultPrice, sortOrder: w.sortOrder }),
    fields: [
      { name: 'title', label: 'Название' },
      { name: 'defaultPrice', label: 'Цена по умолчанию', type: 'number' },
      { name: 'sortOrder', label: 'Порядок', type: 'number' },
    ],
  },
  delete: {
    endpoint: (w) => `/admin/installation-works/${w.id}`,
    canDelete: (w) => !w.isBase,
  },
};

export default function InstallationWorksPage() {
  return <CrudPage config={config} />;
}
