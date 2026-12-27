import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import VenuesPage from './VenuesPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const venues = [{ id: 10, name: 'ZenAir', logoUrl: null, bannerUrl: null, phone: '+375 (29) 855-55-96', address: null }];

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <VenuesPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
let createdBody: unknown;
let currentVenues: typeof venues;

beforeEach(() => {
  createdBody = null;
  currentVenues = [...venues];
  fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url.includes('/auth/refresh')) {
      return Promise.resolve(
        jsonResponse({ accessToken: 'token', manager: { id: 2, email: 'admin@example.by', name: null, role: 'ADMIN', venue: null } }),
      );
    }
    if (url.includes('/images/upload')) {
      return Promise.resolve(jsonResponse({ url: '/uploads/venue-logo.png' }));
    }
    if (url.includes('/admin/venues') && init?.method === 'POST') {
      createdBody = JSON.parse(init.body as string);
      const created = { id: 20, name: 'Новое', logoUrl: null, bannerUrl: null, phone: '+375291112233', address: null };
      currentVenues = [...currentVenues, created];
      return Promise.resolve(jsonResponse(created, 201));
    }
    if (url.includes('/admin/venues')) {
      return Promise.resolve(jsonResponse(currentVenues));
    }
    return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
});

describe('<VenuesPage>', () => {
  it('показывает список существующих заведений', async () => {
    renderPage();

    expect(await screen.findByText('ZenAir')).toBeInTheDocument();
    expect(screen.getByText('+375 (29) 855-55-96')).toBeInTheDocument();
  });

  it('создаёт заведение с пустым меню', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('ZenAir');
    await user.type(screen.getByLabelText('Название'), 'Новое');
    await user.type(screen.getByLabelText('Телефон'), '+375291112233');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    await screen.findByText('Новое');
    expect(createdBody).toEqual(expect.objectContaining({ name: 'Новое', phone: '+375291112233' }));
    expect((createdBody as Record<string, unknown>).templateVenueId).toBeUndefined();
  });

  it('«Ссылка на логотип» заменена загрузкой файла — превью и url попадают в POST /admin/venues', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('ZenAir');
    expect(screen.queryByLabelText('Ссылка на логотип')).not.toBeInTheDocument();

    const file = new File(['фейковые байты'], 'logo.png', { type: 'image/png' });
    await user.upload(screen.getByTestId('crud-create-logoUrl'), file);
    await screen.findByAltText('Логотип');

    await user.type(screen.getByLabelText('Название'), 'Новое');
    await user.type(screen.getByLabelText('Телефон'), '+375291112233');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    await screen.findByText('Новое');
    expect(createdBody).toEqual(expect.objectContaining({ logoUrl: '/uploads/venue-logo.png' }));
  });

  it('баннер для КП загружается отдельным полем и попадает в POST /admin/venues', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('ZenAir');

    const file = new File(['фейковые байты'], 'banner.png', { type: 'image/png' });
    await user.upload(screen.getByTestId('crud-create-bannerUrl'), file);
    await screen.findByAltText('Баннер для КП');

    await user.type(screen.getByLabelText('Название'), 'Новое');
    await user.type(screen.getByLabelText('Телефон'), '+375291112233');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    await screen.findByText('Новое');
    expect(createdBody).toEqual(expect.objectContaining({ bannerUrl: '/uploads/venue-logo.png' }));
  });

  it('пустое название отклоняется валидацией, запрос не уходит', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('ZenAir');
    await user.type(screen.getByLabelText('Телефон'), '+375291112233');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('Введите название')).toBeInTheDocument();
    expect(createdBody).toBeNull();
  });
});
