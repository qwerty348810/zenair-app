import { useState } from 'react';
import { useForm, type FieldValues, type Path } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, ApiError } from '../lib/api';
import { ImageUploadField } from '../components/ImageUploadField';
import type { CrudConfig, CrudEditConfig, CrudField } from './types';

// Универсальный список+форма-создания (+опционально инлайн-редактирование/
// удаление), конфигурируемый декларативно — вместо того, чтобы в каждом
// новом разделе ПУ вручную повторять один и тот же список+форма+create-
// мутация (см. VenuesPage.tsx/InstallationWorksPage.tsx в apps/web, ~85%
// которых — этот самый повторяющийся код). Синглтон-формы (одна запись без
// списка, как VenueProfilePage) через этот движок не заводим — им список
// не нужен в принципе.
export function CrudPage<
  T,
  TCreateInput extends FieldValues,
  TCreateOutput extends FieldValues = TCreateInput,
  TUpdateInput extends FieldValues = TCreateInput,
  TUpdateOutput extends FieldValues = TUpdateInput,
>({
  config,
}: {
  config: CrudConfig<T, TCreateInput, TCreateOutput, TUpdateInput, TUpdateOutput>;
}) {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | number | null>(null);

  const { data: items, isLoading } = useQuery({
    queryKey: config.queryKey,
    queryFn: async (): Promise<T[]> => {
      const data = await apiFetch<unknown>(config.listEndpoint, { accessToken: accessToken ?? undefined });
      return config.listResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });

  const form = useForm<TCreateInput, unknown, TCreateOutput>({ resolver: zodResolver(config.createSchema) });
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = form;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: config.queryKey });
  };

  const createItem = useMutation({
    mutationFn: async (input: TCreateOutput) => {
      await apiFetch(config.createEndpoint, {
        method: 'POST',
        body: JSON.stringify(input),
        accessToken: accessToken ?? undefined,
      });
    },
    onSuccess: () => {
      refresh();
      reset();
    },
  });

  const onSubmit = handleSubmit(async (input) => {
    setFormError(null);
    try {
      await createItem.mutateAsync(input);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Не удалось создать запись');
    }
  });

  const hasActionsColumn = Boolean(config.edit || config.delete || config.rowActions);

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-gray-200 p-4">
        <h2 className="mb-3 text-sm font-semibold text-gray-800">{config.createButtonLabel ?? 'Новая запись'}</h2>
        <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-end gap-3">
          {config.fields.map((field) =>
            field.type === 'image' ? (
              <ImageUploadField
                key={field.name}
                label={field.label}
                value={watch(field.name as unknown as Path<TCreateInput>) as string | undefined}
                onChange={(url) => setValue(field.name as unknown as Path<TCreateInput>, url as never, { shouldDirty: true })}
                fileInputTestId={`crud-create-${field.name}`}
                hint={field.imageHint}
                previewClassName={field.imagePreviewClassName}
                expectedShape={field.imageShape}
              />
            ) : (
              <div key={field.name}>
                <label htmlFor={`crud-${field.name}`} className="block text-sm font-medium text-gray-700">
                  {field.label}
                </label>
                <input
                  id={`crud-${field.name}`}
                  type={field.type ?? 'text'}
                  step={field.type === 'number' ? '0.01' : undefined}
                  placeholder={field.placeholder}
                  className="mt-1 rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
                  {...register(field.name as unknown as Path<TCreateInput>, field.type === 'number' ? { valueAsNumber: true } : {})}
                />
                {errors[field.name] && <p className="mt-1 text-sm text-red-600">{String(errors[field.name]?.message ?? '')}</p>}
              </div>
            ),
          )}
          {config.renderExtraCreateFields?.(form, items)}
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
          >
            Создать
          </button>
        </form>
        {formError && <p className="mt-2 text-sm text-red-600">{formError}</p>}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-gray-800">{config.title}</h2>
        {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
        {items && items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-gray-500">
                  {config.columns.map((col) => (
                    <th key={col.key} className="py-2 pr-4 font-medium">
                      {col.label}
                    </th>
                  ))}
                  {hasActionsColumn && <th className="py-2" />}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const rowKey = config.getRowKey(item);
                  if (config.edit && editingKey === rowKey) {
                    return (
                      <EditRow
                        key={rowKey}
                        item={item}
                        edit={config.edit}
                        colSpan={config.columns.length + (hasActionsColumn ? 1 : 0)}
                        accessToken={accessToken}
                        onDone={() => {
                          refresh();
                          setEditingKey(null);
                        }}
                        onCancel={() => setEditingKey(null)}
                      />
                    );
                  }
                  return (
                    <Row
                      key={rowKey}
                      item={item}
                      config={config}
                      accessToken={accessToken}
                      refresh={refresh}
                      onEdit={() => setEditingKey(rowKey)}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Row<T, TCreateInput extends FieldValues, TCreateOutput extends FieldValues, TUpdateInput extends FieldValues, TUpdateOutput extends FieldValues>({
  item,
  config,
  accessToken,
  refresh,
  onEdit,
}: {
  item: T;
  config: CrudConfig<T, TCreateInput, TCreateOutput, TUpdateInput, TUpdateOutput>;
  accessToken: string | null;
  refresh: () => void;
  onEdit: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  const deleteItem = useMutation({
    mutationFn: async () => {
      if (!config.delete) return;
      await apiFetch(config.delete.endpoint(item), { method: 'DELETE', accessToken: accessToken ?? undefined });
    },
    onSuccess: refresh,
  });

  const onDelete = async () => {
    setError(null);
    try {
      await deleteItem.mutateAsync();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не удалось удалить');
    }
  };

  const canDelete = config.delete && (config.delete.canDelete ? config.delete.canDelete(item) : true);
  const hasActionsColumn = Boolean(config.edit || config.delete || config.rowActions);

  return (
    <tr className="border-b border-gray-100 align-top">
      {config.columns.map((col) => (
        <td key={col.key} className="py-2 pr-4">
          {col.render ? col.render(item) : String((item as Record<string, unknown>)[col.key] ?? '')}
        </td>
      ))}
      {hasActionsColumn && (
        <td className="py-2 text-right">
          <div className="flex items-center justify-end gap-2">
            {config.rowActions?.(item, { refresh })}
            {config.edit && (
              <button type="button" onClick={onEdit} className="text-sm font-medium text-brand hover:underline">
                Изменить
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                disabled={deleteItem.isPending}
                onClick={() => void onDelete()}
                className="text-sm font-medium text-red-600 hover:underline disabled:opacity-50"
              >
                Удалить
              </button>
            )}
          </div>
          {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
        </td>
      )}
    </tr>
  );
}

function EditRow<T, TUpdateInput extends FieldValues, TUpdateOutput extends FieldValues>({
  item,
  edit,
  colSpan,
  accessToken,
  onDone,
  onCancel,
}: {
  item: T;
  edit: CrudEditConfig<T, TUpdateInput, TUpdateOutput>;
  colSpan: number;
  accessToken: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { isSubmitting },
  } = useForm<TUpdateInput, unknown, TUpdateOutput>({ resolver: zodResolver(edit.schema), defaultValues: edit.getDefaults(item) as never });

  const updateItem = useMutation({
    mutationFn: async (input: TUpdateOutput) => {
      await apiFetch(edit.endpoint(item), { method: 'PATCH', body: JSON.stringify(input), accessToken: accessToken ?? undefined });
    },
    onSuccess: onDone,
  });

  const onSubmit = handleSubmit(async (input) => {
    setFormError(null);
    try {
      await updateItem.mutateAsync(input);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Не удалось сохранить');
    }
  });

  return (
    <tr className="border-b border-gray-100 bg-panel/40">
      <td colSpan={colSpan} className="py-2">
        <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-end gap-3">
          {edit.fields.map((field: CrudField<TUpdateInput>) =>
            field.type === 'image' ? (
              <ImageUploadField
                key={field.name}
                label={field.label}
                value={watch(field.name as unknown as Path<TUpdateInput>) as string | undefined}
                onChange={(url) => setValue(field.name as unknown as Path<TUpdateInput>, url as never, { shouldDirty: true })}
                fileInputTestId={`crud-edit-${field.name}`}
                hint={field.imageHint}
                previewClassName={field.imagePreviewClassName}
                expectedShape={field.imageShape}
              />
            ) : (
              <div key={field.name}>
                <label className="block text-xs font-medium text-gray-700">{field.label}</label>
                <input
                  type={field.type ?? 'text'}
                  step={field.type === 'number' ? '0.01' : undefined}
                  className="mt-1 rounded border border-gray-300 px-2 py-1 text-sm focus:border-brand focus:outline-none"
                  {...register(field.name as unknown as Path<TUpdateInput>, field.type === 'number' ? { valueAsNumber: true } : {})}
                />
              </div>
            ),
          )}
          {formError && <p className="text-sm text-red-600">{formError}</p>}
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
          >
            Сохранить
          </button>
          <button type="button" onClick={onCancel} className="rounded px-3 py-1.5 text-sm text-gray-600 hover:bg-panel">
            Отмена
          </button>
        </form>
      </td>
    </tr>
  );
}
