import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { authResponseSchema, type Manager } from '@zenair/shared';
import { apiFetch, setAuthRefreshHandler } from '../lib/api';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  status: AuthStatus;
  manager: Manager | null;
  accessToken: string | null;
  // В отличие от apps/web/apps/pu/apps/installer здесь нет login(email,
  // password) — вход только по PIN (см. ARCHITECTURE.md, «Терминал»);
  // email/пароль используется только один раз для terminal-bind, отдельно
  // от сессии (см. pages/BindPage.tsx, не ходит через этот контекст).
  pinLogin(managerId: number, pin: string): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [manager, setManager] = useState<Manager | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // Тихое восстановление сессии по refresh-cookie при загрузке страницы и
  // тихий рефреш при истечении access-токена посреди смены (см. lib/api.ts —
  // apiFetch дёргает это сама при 401). Неудача переводит status в
  // unauthenticated — Screen (App.tsx) сам возвращает на экран выбора PIN.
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

  const pinLogin = useCallback(async (managerId: number, pin: string) => {
    const data = await apiFetch<unknown>('/auth/pin-login', {
      method: 'POST',
      body: JSON.stringify({ managerId, pin }),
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
    () => ({ status, manager, accessToken, pinLogin, logout }),
    [status, manager, accessToken, pinLogin, logout],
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
