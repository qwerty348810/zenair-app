import '../env';
import jwt from 'jsonwebtoken';

const ACCESS_TOKEN_TTL = '15m';
const REFRESH_TOKEN_TTL = '30d';
export const REFRESH_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type SecretName = 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET';

function getSecret(name: SecretName): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Переменная окружения ${name} не задана`);
  }
  return value;
}

export function signAccessToken(managerId: number): string {
  return jwt.sign({ sub: managerId }, getSecret('JWT_ACCESS_SECRET'), {
    expiresIn: ACCESS_TOKEN_TTL,
  });
}

export function signRefreshToken(managerId: number): string {
  return jwt.sign({ sub: managerId }, getSecret('JWT_REFRESH_SECRET'), {
    expiresIn: REFRESH_TOKEN_TTL,
  });
}

/** Возвращает id менеджера из токена или null, если токен невалиден/просрочен. */
export function verifyAccessToken(token: string): number | null {
  try {
    const decoded = jwt.verify(token, getSecret('JWT_ACCESS_SECRET'));
    return extractManagerId(decoded);
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): number | null {
  try {
    const decoded = jwt.verify(token, getSecret('JWT_REFRESH_SECRET'));
    return extractManagerId(decoded);
  } catch {
    return null;
  }
}

function extractManagerId(decoded: jwt.JwtPayload | string): number | null {
  if (typeof decoded === 'string') {
    return null;
  }
  const sub = (decoded as { sub?: unknown }).sub;
  return typeof sub === 'number' ? sub : null;
}
