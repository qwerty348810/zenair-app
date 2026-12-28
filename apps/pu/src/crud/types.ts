import type { ReactNode } from 'react';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
import type { ZodType } from 'zod';

export interface CrudColumn<T> {
  key: string;
  label: string;
  render?: (item: T) => ReactNode;
}

export interface CrudField<TInput extends FieldValues> {
  name: Extract<keyof TInput, string>;
  label: string;
  // 'image' — загрузка файла с превью вместо текстового инпута (см.
  // components/ImageUploadField.tsx), для полей вроде Venue.logoUrl. Значение
  // в форме остаётся обычной строкой (url загруженного файла) — движок сам
  // решает через setValue(), register() для 'image' не задействован.
  type?: 'text' | 'password' | 'number' | 'image';
  placeholder?: string;
  // Только для type: 'image' — переопределяют дефолты ImageUploadField
  // (квадратный логотип), когда поле по смыслу другое (например,
  // Venue.bannerUrl — широкое изображение).
  imageHint?: string;
  imagePreviewClassName?: string;
  // Как и ImageUploadField.expectedShape — по умолчанию там 'square', явно
  // указываем только для широких картинок (например, Venue.bannerUrl).
  imageShape?: 'square' | 'wide';
}

export interface CrudEditConfig<T, TUpdateInput extends FieldValues, TUpdateOutput extends FieldValues = TUpdateInput> {
  // zod v4: input/output типы схемы разошлись на optional-полях, поэтому оба
  // генерика задаются явно — input для формы, output для результата валидации.
  schema: ZodType<TUpdateOutput, TUpdateInput>;
  endpoint: (item: T) => string;
  fields: CrudField<TUpdateInput>[];
  getDefaults: (item: T) => TUpdateInput;
}

export interface CrudDeleteConfig<T> {
  endpoint: (item: T) => string;
  // Часть записей нельзя удалять (например, базовая строка монтажа,
  // см. InstallationWorksPage.tsx в apps/web) — по умолчанию можно всё.
  canDelete?: (item: T) => boolean;
}

export interface CrudConfig<
  T,
  TCreateInput extends FieldValues,
  TCreateOutput extends FieldValues = TCreateInput,
  TUpdateInput extends FieldValues = TCreateInput,
  TUpdateOutput extends FieldValues = TUpdateInput,
> {
  title: string;
  // Ключ для TanStack Query — тот же принцип, что и в существующих
  // admin/venue-страницах apps/web (см. VenuesPage.tsx/InstallationWorksPage.tsx).
  queryKey: unknown[];
  listEndpoint: string;
  listResponseSchema: ZodType<T[]>;
  createSchema: ZodType<TCreateOutput, TCreateInput>;
  createEndpoint: string;
  createButtonLabel?: string;
  columns: CrudColumn<T>[];
  fields: CrudField<TCreateInput>[];
  // Эскейп-хэтч для полей формы создания, которые не сводятся к plain
  // text/password/number-инпуту (select с опциями, условная видимость по
  // watch() — см. VenuesPage.tsx "Каталог"/UsersPage.tsx "Роль"+"Заведение"
  // в apps/web). Рендерится в том же <form>, участвует в том же submit.
  renderExtraCreateFields?: (form: UseFormReturn<TCreateInput, unknown, TCreateOutput>, items: T[] | undefined) => ReactNode;
  getRowKey: (item: T) => string | number;
  // Инлайн-редактирование по клику «Изменить» — переключает строку в форму
  // с полями edit.fields, как в VenuesPage.tsx/InstallationWorksPage.tsx.
  edit?: CrudEditConfig<T, TUpdateInput, TUpdateOutput>;
  delete?: CrudDeleteConfig<T>;
  // Эскейп-хэтч для того, что не сводится к generic edit/delete (роль/
  // активность/self-lock и т.п., см. UsersPage.tsx в apps/web) — движок не
  // пытается это обобщить, просто даёт слот в строке таблицы.
  rowActions?: (item: T, ctx: { refresh: () => void }) => ReactNode;
}
