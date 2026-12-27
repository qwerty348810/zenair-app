const API_BASE = '/api';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface ApiFetchOptions extends RequestInit {
  accessToken?: string;
}

// Тихий рефреш access-токена при истечении посреди сессии (см. AuthContext,
// который регистрирует здесь свой refreshAccessToken). Токен живёт 15 минут
// (auth/jwt.ts) — на долгом выезде монтажника это может истечь посреди работы.
type RefreshHandler = () => Promise<string | null>;
let refreshHandler: RefreshHandler | null = null;

export function setAuthRefreshHandler(handler: RefreshHandler | null): void {
  refreshHandler = handler;
}

/** Обёртка над fetch: JSON тело, refresh-cookie всегда с запросом, единый формат ошибок. */
export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  return doFetch<T>(path, options, true);
}

async function doFetch<T>(path: string, options: ApiFetchOptions, allowRetry: boolean): Promise<T> {
  const { accessToken, headers, ...rest } = options;
  // FormData (загрузка фото подтверждения, см. images/upload) — Content-Type
  // со своим boundary должен проставить сам браузер, ручной 'application/json'
  // сломал бы multipart-парсинг на бэке.
  const isFormData = rest.body instanceof FormData;

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    credentials: 'include',
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
  });

  // 401 на запросе, который уже нёс access-токен, — скорее всего он истёк, а
  // не то, что пользователь и правда не авторизован. allowRetry защищает от
  // цикла (например, если сам /auth/refresh вдруг тоже ответит 401 — он идёт
  // без accessToken, так что сюда не попадёт вовсе).
  if (res.status === 401 && accessToken && allowRetry && refreshHandler) {
    const newToken = await refreshHandler();
    if (newToken) {
      return doFetch<T>(path, { ...options, accessToken: newToken }, false);
    }
  }

  if (!res.ok) {
    const message = await res
      .json()
      .then((data: unknown) =>
        typeof data === 'object' && data && 'error' in data && typeof data.error === 'string'
          ? data.error
          : 'Ошибка запроса',
      )
      .catch(() => 'Ошибка запроса');
    throw new ApiError(res.status, message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}
