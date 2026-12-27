import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { authResponseSchema, type LoginInput, type Manager } from '@zenair/shared';
import { apiFetch, setAuthRefreshHandler } from '../lib/api';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  status: AuthStatus;
  manager: Manager | null;
  accessToken: string | null;
  login(input: LoginInput): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [manager, setManager] = useState<Manager | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // Один и тот же путь для двух случаев: тихое восстановление сессии по
  // refresh-cookie при загрузке приложения и тихий рефреш при истечении
  // access-токена посреди работы (см. lib/api.ts — apiFetch регистрирует эту
  // функцию и дёргает её сама при 401). Неудача переводит status в
  // unauthenticated — ProtectedRoute сам реагирует на смену и уводит на /login,
  // отдельного редиректа отсюда не требуется.
  //
  // Refresh-cookie общая для app.zenair.by/, /pu и /installer (один домен) —
  // монтажник, уже вошедший где-то ещё под тем же браузером, тут авторизуется
  // молча, без повторного ввода пароля (в реальности такое совпадение редко —
  // у монтажника обычно нет причин заходить в /pu — но приём тот же).
  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    try {
      const data = await apiFetch<unknown>('/auth/refresh', { method: 'POST' });
      const parsed = authResponseSchema.parse(data);
      setAccessToken(parsed.accessToken);
      setManager(parsed.manager);
      setStatus('authenticated');
      return parsed.accessToken;
    } catch {
      setAccessToken(null);
      setManager(null);
      setStatus('unauthenticated');
      return null;
    }
  }, []);

  useEffect(() => {
    void refreshAccessToken();
  }, [refreshAccessToken]);

  useEffect(() => {
    setAuthRefreshHandler(refreshAccessToken);
    return () => setAuthRefreshHandler(null);
  }, [refreshAccessToken]);

  const login = useCallback(async (input: LoginInput) => {
    const data = await apiFetch<unknown>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    const parsed = authResponseSchema.parse(data);
    setAccessToken(parsed.accessToken);
    setManager(parsed.manager);
    setStatus('authenticated');
  }, []);

  const logout = useCallback(async () => {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setAccessToken(null);
    setManager(null);
    setStatus('unauthenticated');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, manager, accessToken, login, logout }),
    [status, manager, accessToken, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth должен использоваться внутри <AuthProvider>');
  }
  return ctx;
}
