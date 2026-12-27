import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { z } from 'zod';
import { AuthProvider } from '../auth/AuthContext';
import { CrudPage } from './CrudPage';
import type { CrudConfig } from './types';

// Проверяем движок на синтетической сущности, а не на реальном разделе —
// движок ещё не используется ни одной настоящей страницей ПУ (первой
// перенесённой страницей стала синглтон-форма VenueProfilePage, которая
// через CrudPage не идёт в принципе, см. её комментарий), поэтому это
// единственная проверка, что список/форма-создания/валидация/rowActions
// действительно работают до того, как на движок сядет первый список.
interface Widget {
  id: number;
  name: string;
}

const widgetSchema = z.object({ id: z.number(), name: z.string() });
const widgetCreateSchema = z.object({ name: z.string().min(1, 'Введите название') });
type WidgetCreateInput = z.infer<typeof widgetCreateSchema>;

const baseConfig: CrudConfig<Widget, WidgetCreateInput> = {
  title: 'Виджеты',
  queryKey: ['test', 'widgets'],
  listEndpoint: '/test/widgets',
  listResponseSchema: z.array(widgetSchema),
  createSchema: widgetCreateSchema,
  createEndpoint: '/test/widgets',
  createButtonLabel: 'Новый виджет',
  columns: [{ key: 'name', label: 'Название' }],
  fields: [{ name: 'name', label: 'Название' }],
  getRowKey: (w) => w.id,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderCrud(config: CrudConfig<Widget, WidgetCreateInput> = baseConfig) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <CrudPage config={config} />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
let widgets: Widget[];
let createdBody: unknown;

beforeEach(() => {
  widgets = [{ id: 1, name: 'Первый' }];
  createdBody = null;
  fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url.includes('/auth/refresh')) {
      return Promise.resolve(
        jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'admin@example.by', name: null, role: 'ADMIN', venue: null } }),
      );
    }
    if (url.includes('/test/widgets') && init?.method === 'POST') {
      createdBody = JSON.parse(init.body as string);
      const created = { id: 2, name: (createdBody as WidgetCreateInput).name };
      widgets = [...widgets, created];
      return Promise.resolve(jsonResponse(created, 201));
    }
    if (url.includes('/test/widgets')) {
      return Promise.resolve(jsonResponse(widgets));
    }
    return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
});

describe('<CrudPage>', () => {
  it('показывает список записей из listEndpoint', async () => {
    renderCrud();
    expect(await screen.findByText('Первый')).toBeInTheDocument();
  });

  it('создаёт запись через форму и обновляет список', async () => {
    const user = userEvent.setup();
    renderCrud();

    await screen.findByText('Первый');
    await user.type(screen.getByLabelText('Название'), 'Второй');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    await screen.findByText('Второй');
    expect(createdBody).toEqual({ name: 'Второй' });
  });

  it('пустое обязательное поле отклоняется валидацией, запрос не уходит', async () => {
    const user = userEvent.setup();
    renderCrud();

    await screen.findByText('Первый');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('Введите название')).toBeInTheDocument();
    expect(createdBody).toBeNull();
  });

  it('rowActions рендерится в строке таблицы', async () => {
    renderCrud({ ...baseConfig, rowActions: (item) => <button>Удалить {item.name}</button> });
    expect(await screen.findByRole('button', { name: 'Удалить Первый' })).toBeInTheDocument();
  });

  it('инлайн-редактирование сохраняет запись через PATCH', async () => {
    const user = userEvent.setup();
    let patchedBody: unknown = null;
    fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'admin@example.by', name: null, role: 'ADMIN', venue: null } }),
        );
      }
      if (url.includes('/test/widgets/1') && init?.method === 'PATCH') {
        patchedBody = JSON.parse(init.body as string);
        widgets = widgets.map((w) => (w.id === 1 ? { ...w, ...(patchedBody as object) } : w));
        return Promise.resolve(jsonResponse(widgets[0]));
      }
      if (url.includes('/test/widgets')) {
        return Promise.resolve(jsonResponse(widgets));
      }
      return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderCrud({
      ...baseConfig,
      edit: {
        schema: widgetCreateSchema,
        endpoint: (w) => `/test/widgets/${w.id}`,
        fields: [{ name: 'name', label: 'Название' }],
        getDefaults: (w) => ({ name: w.name }),
      },
    });

    await screen.findByText('Первый');
    await user.click(screen.getByRole('button', { name: 'Изменить' }));
    const editInput = screen.getByDisplayValue('Первый');
    await user.clear(editInput);
    await user.type(editInput, 'Переименован');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await screen.findByText('Переименован');
    expect(patchedBody).toEqual({ name: 'Переименован' });
  });

  it('удаление вызывает DELETE и убирает запись из списка', async () => {
    const user = userEvent.setup();
    fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'admin@example.by', name: null, role: 'ADMIN', venue: null } }),
        );
      }
      if (url.includes('/test/widgets/1') && init?.method === 'DELETE') {
        widgets = widgets.filter((w) => w.id !== 1);
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.includes('/test/widgets')) {
        return Promise.resolve(jsonResponse(widgets));
      }
      return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderCrud({ ...baseConfig, delete: { endpoint: (w) => `/test/widgets/${w.id}` } });

    await screen.findByText('Первый');
    await user.click(screen.getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(screen.queryByText('Первый')).not.toBeInTheDocument());
  });
});
