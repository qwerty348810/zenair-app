import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import VenueProfilePage from './VenueProfilePage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const venue = { id: 1, name: 'ZenAir Центр', logoUrl: null, bannerUrl: null, phone: '+375291112233', address: null };

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <VenueProfilePage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
let patchedBody: unknown;

beforeEach(() => {
  patchedBody = null;
  fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url.includes('/auth/refresh')) {
      return Promise.resolve(
        jsonResponse({ accessToken: 'token', manager: { id: 2, email: 'manager@example.by', name: null, role: 'MANAGER', venue: null } }),
      );
    }
    if (url.includes('/images/upload')) {
      return Promise.resolve(jsonResponse({ url: '/uploads/new-logo.png' }));
    }
    if (url.includes('/venue') && init?.method === 'PATCH') {
      patchedBody = JSON.parse(init.body as string);
      return Promise.resolve(jsonResponse({ ...venue, ...(patchedBody as object) }));
    }
    if (url.includes('/venue')) {
      return Promise.resolve(jsonResponse(venue));
    }
    return Promise.resolve(jsonResponse({ error: 'not found' }, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
});

describe('<VenueProfilePage>', () => {
  it('показывает текущие данные заведения', async () => {
    renderPage();
    expect(await screen.findByDisplayValue('ZenAir Центр')).toBeInTheDocument();
    expect(screen.getByDisplayValue('+375291112233')).toBeInTheDocument();
  });

  it('сохраняет изменённое название через PATCH /venue', async () => {
    const user = userEvent.setup();
    renderPage();

    const nameInput = await screen.findByDisplayValue('ZenAir Центр');
    await user.clear(nameInput);
    await user.type(nameInput, 'ZenAir Юг');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await screen.findByText('Сохранено');
    expect(patchedBody).toEqual(expect.objectContaining({ name: 'ZenAir Юг' }));
  });

  it('без логотипа показывает заглушку, после загрузки — превью, и логотип попадает в PATCH /venue', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByDisplayValue('ZenAir Центр');
    expect(screen.queryByAltText('Логотип')).not.toBeInTheDocument();

    const file = new File(['фейковые байты'], 'logo.png', { type: 'image/png' });
    await user.upload(screen.getByTestId('logo-file-input'), file);

    const preview = await screen.findByAltText('Логотип');
    expect(preview).toHaveAttribute('src', '/uploads/new-logo.png');
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/images/upload'), expect.objectContaining({ method: 'POST' }));

    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await screen.findByText('Сохранено');
    expect(patchedBody).toEqual(expect.objectContaining({ logoUrl: '/uploads/new-logo.png' }));
  });

  it('баннер загружается независимо от логотипа и попадает в PATCH /venue', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByDisplayValue('ZenAir Центр');
    expect(screen.queryByAltText('Баннер для КП')).not.toBeInTheDocument();

    const file = new File(['фейковые байты'], 'banner.png', { type: 'image/png' });
    await user.upload(screen.getByTestId('banner-file-input'), file);

    const preview = await screen.findByAltText('Баннер для КП');
    expect(preview).toHaveAttribute('src', '/uploads/new-logo.png');

    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await screen.findByText('Сохранено');
    expect(patchedBody).toEqual(expect.objectContaining({ bannerUrl: '/uploads/new-logo.png' }));
    // Логотип не менялся — не должен внезапно попасть в тело как изменённый.
    expect((patchedBody as Record<string, unknown>).logoUrl).toBeUndefined();
  });
});
