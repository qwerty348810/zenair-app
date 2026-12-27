import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  installationWorkCreateSchema,
  installationWorkUpdateSchema,
  installationWorkSchema,
  type InstallationWork,
  type InstallationWorkCreateInput,
  type InstallationWorkUpdateInput,
} from '@zenair/shared';
import { useAuth } from '../../auth/AuthContext';
import { useInstallationWorks } from '../../hooks/useInstallationWorks';
import { apiFetch, ApiError } from '../../lib/api';

export default function InstallationWorksPage() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const { data: works, isLoading } = useInstallationWorks();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<InstallationWorkCreateInput>({ resolver: zodResolver(installationWorkCreateSchema) });

  const createWork = useMutation({
    mutationFn: async (input: InstallationWorkCreateInput): Promise<InstallationWork> => {
      const data = await apiFetch<unknown>('/admin/installation-works', {
        method: 'POST',
        body: JSON.stringify(input),
        accessToken: accessToken ?? undefined,
      });
      return installationWorkSchema.parse(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['installation-works'] });
      reset();
    },
  });

  const onSubmit = handleSubmit(async (input) => {
    setFormError(null);
    try {
      await createWork.mutateAsync(input);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Не удалось создать работу');
    }
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="rounded-lg border border-gray-200 p-4">
        <h2 className="mb-3 text-sm font-semibold text-gray-800">Новая работа</h2>
        <p className="mb-3 text-xs text-gray-500">
          Код — внутренний идентификатор, после создания не меняется. Базовая строка «Монтаж оборудования» заведена отдельно
          и здесь не создаётся.
        </p>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <div>
            <label htmlFor="work-code" className="block text-sm font-medium text-gray-700">
              Код
            </label>
            <input
              id="work-code"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('code')}
            />
            {errors.code && <p className="mt-1 text-sm text-red-600">{errors.code.message}</p>}
          </div>

          <div>
            <label htmlFor="work-title" className="block text-sm font-medium text-gray-700">
              Название
            </label>
            <input
              id="work-title"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('title')}
            />
            {errors.title && <p className="mt-1 text-sm text-red-600">{errors.title.message}</p>}
          </div>

          <div>
            <label htmlFor="work-price" className="block text-sm font-medium text-gray-700">
              Цена по умолчанию
            </label>
            <input
              id="work-price"
              type="number"
              step="0.01"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('defaultPrice', { valueAsNumber: true })}
            />
            {errors.defaultPrice && <p className="mt-1 text-sm text-red-600">{errors.defaultPrice.message}</p>}
          </div>

          <div>
            <label htmlFor="work-sort" className="block text-sm font-medium text-gray-700">
              Порядок
            </label>
            <input
              id="work-sort"
              type="number"
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 focus:border-brand focus:outline-none"
              {...register('sortOrder', { valueAsNumber: true })}
            />
            {errors.sortOrder && <p className="mt-1 text-sm text-red-600">{errors.sortOrder.message}</p>}
          </div>

          {formError && <p className="text-sm text-red-600">{formError}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
          >
            Создать работу
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-gray-800">Работы</h2>
        {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
        <ul className="space-y-2">
          {works?.map((work) => (
            <WorkRow key={work.id} work={work} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function WorkRow({ work }: { work: InstallationWork }) {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<InstallationWorkUpdateInput>({
    resolver: zodResolver(installationWorkUpdateSchema),
    defaultValues: { title: work.title, defaultPrice: work.defaultPrice, sortOrder: work.sortOrder },
  });

  const updateWork = useMutation({
    mutationFn: async (input: InstallationWorkUpdateInput): Promise<InstallationWork> => {
      const data = await apiFetch<unknown>(`/admin/installation-works/${work.id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
        accessToken: accessToken ?? undefined,
      });
      return installationWorkSchema.parse(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['installation-works'] });
      setEditing(false);
    },
  });

  const deleteWork = useMutation({
    mutationFn: async () => {
      await apiFetch(`/admin/installation-works/${work.id}`, {
        method: 'DELETE',
        accessToken: accessToken ?? undefined,
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['installation-works'] }),
  });

  const onSubmit = handleSubmit(async (input) => {
    setFormError(null);
    try {
      await updateWork.mutateAsync(input);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Не удалось сохранить');
    }
  });

  const onDelete = async () => {
    setFormError(null);
    try {
      await deleteWork.mutateAsync();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Не удалось удалить');
    }
  };

  if (!editing) {
    return (
      <li className="rounded border border-gray-200 p-3 text-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-medium text-gray-900">
              {work.title} {work.isBase && <span className="text-xs text-gray-500">(базовая)</span>}
            </p>
            <p className="text-gray-500">
              {work.code} · {work.defaultPrice} · порядок {work.sortOrder}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={() => setEditing(true)} className="text-sm font-medium text-brand hover:underline">
              Изменить
            </button>
            {!work.isBase && (
              <button
                type="button"
                disabled={deleteWork.isPending}
                onClick={onDelete}
                className="text-sm font-medium text-red-600 hover:underline disabled:opacity-50"
              >
                Удалить
              </button>
            )}
          </div>
        </div>
        {formError && <p className="mt-1 text-sm text-red-600">{formError}</p>}
      </li>
    );
  }

  return (
    <li className="rounded border border-gray-200 p-3 text-sm">
      <form onSubmit={onSubmit} noValidate className="space-y-2">
        <input className="w-full rounded border border-gray-300 px-2 py-1" {...register('title')} />
        <input type="number" step="0.01" className="w-full rounded border border-gray-300 px-2 py-1" {...register('defaultPrice', { valueAsNumber: true })} />
        <input type="number" className="w-full rounded border border-gray-300 px-2 py-1" {...register('sortOrder', { valueAsNumber: true })} />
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
