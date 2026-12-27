import { describe, it, expect, vi, afterEach } from 'vitest';
import { apiFetch, ApiError, setAuthRefreshHandler } from './api';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

afterEach(() => {
  setAuthRefreshHandler(null);
});

describe('apiFetch — тихий рефреш access-токена при 401', () => {
  it('без зарегистрированного refresh-хендлера 401 просто бросает ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'истёк' }, 401)));

    await expect(apiFetch('/venue', { accessToken: 'old' })).rejects.toThrow(ApiError);
  });

  it('запрос без accessToken при 401 не дёргает refresh-хендлер вовсе', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'нет сессии' }, 401)));
    const handler = vi.fn();
    setAuthRefreshHandler(handler);

    await expect(apiFetch('/auth/refresh', { method: 'POST' })).rejects.toThrow(ApiError);
    expect(handler).not.toHaveBeenCalled();
  });

  it('на успешный рефреш повторяет запрос один раз с новым токеном', async () => {
    let call = 0;
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      call += 1;
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (call === 1) {
        expect(auth).toBe('Bearer old');
        return Promise.resolve(jsonResponse({ error: 'истёк' }, 401));
      }
      expect(auth).toBe('Bearer new');
      return Promise.resolve(jsonResponse({ ok: true }));
    });
    vi.stubGlobal('fetch', fetchMock);
    setAuthRefreshHandler(vi.fn().mockResolvedValue('new'));

    const result = await apiFetch('/venue', { accessToken: 'old' });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('если рефреш не удался (null) — бросает исходную ApiError, повтора не было', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: 'истёк' }, 401));
    vi.stubGlobal('fetch', fetchMock);
    setAuthRefreshHandler(vi.fn().mockResolvedValue(null));

    await expect(apiFetch('/venue', { accessToken: 'old' })).rejects.toThrow(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('если повторный запрос тоже 401 — рефреш-хендлер вызывается только один раз (без цикла)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: 'истёк' }, 401));
    vi.stubGlobal('fetch', fetchMock);
    const handler = vi.fn().mockResolvedValue('new');
    setAuthRefreshHandler(handler);

    await expect(apiFetch('/venue', { accessToken: 'old' })).rejects.toThrow(ApiError);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
