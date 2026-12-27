import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import LoginPage from './LoginPage';

function renderLoginPage() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  // Первый вызов при монтировании — попытка тихого refresh, всегда 401 в тестах.
  fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'нет сессии' }), { status: 401 }));
  vi.stubGlobal('fetch', fetchMock);
});

describe('<LoginPage>', () => {
  it('показывает ошибки под полями при пустой отправке и не шлёт запрос', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Введите email')).toBeInTheDocument();
    expect(screen.getByText('Введите пароль')).toBeInTheDocument();
    // Единственный вызов fetch — это тихий refresh при монтировании, логин не ушёл.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('отклоняет некорректный email', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.type(screen.getByLabelText('Пароль'), 'x');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Некорректный email')).toBeInTheDocument();
  });
});
