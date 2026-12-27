import type { CookieOptions, Response } from 'express';
import { REFRESH_COOKIE_MAX_AGE_MS } from './jwt';

export const REFRESH_COOKIE_NAME = 'refreshToken';

// Скоуп cookie сознательно узкий — только эндпоинты авторизации её и читают.
function baseOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/auth',
  };
}

export function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE_NAME, token, { ...baseOptions(), maxAge: REFRESH_COOKIE_MAX_AGE_MS });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, baseOptions());
}
