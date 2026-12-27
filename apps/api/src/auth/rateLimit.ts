import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

/**
 * Ключ лимитера — адрес клиента. Нужен свой, потому что nginx общается с
 * приложением через unix-сокет: TCP-адреса у запроса нет и `req.ip` приходит
 * пустым, а дефолтный генератор в этом случае складывает всех в один ключ —
 * 20 неудачных попыток кого угодно блокировали вход сразу всем (в логе это
 * видно как ERR_ERL_UNDEFINED_IP_ADDRESS).
 *
 * Берём ПОСЛЕДНИЙ адрес из X-Forwarded-For: его подставляет наш nginx, а
 * всё, что клиент прислал в этом заголовке сам, остаётся левее и в расчёт не
 * идёт — иначе лимит обходился бы подделкой заголовка.
 */
export function clientKey(req: Request): string {
  const header = req.headers['x-forwarded-for'];
  const chain = Array.isArray(header) ? header.join(',') : (header ?? '');
  const hops = chain
    .split(',')
    .map((hop) => hop.trim())
    .filter(Boolean);
  const ip = hops.at(-1) ?? req.ip;
  // Без нормализации IPv6 лимит обходится сменой адреса внутри своей /64
  // (её провайдер выдаёт целиком одному абоненту).
  return ip ? ipKeyGenerator(ip) : 'unknown';
}

// Стор лимитера — модульный синглтон, переживает между createApp() внутри
// одного тестового файла (см. auth/router.test.ts — там больше десятка
// вызовов login/pin-login/terminal-bind на один процесс vitest). Vitest сам
// ставит process.env.VITEST — выключаем лимит только под ним, не через
// NODE_ENV (тот в проде тоже могут не выставить).
const skipInTests = () => Boolean(process.env.VITEST);

// PIN — 4 цифры, 10 000 вариантов; email/пароль поддаются обычному брутфорсу.
// Лимит по IP, не по managerId/email — иначе достаточно менять managerId в
// теле запроса, чтобы обойти лимит на конкретный аккаунт.
export const credentialsRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: clientKey,
  message: { error: 'Слишком много попыток, попробуйте позже' },
});

// pin-candidates ничего не проверяет (эндпоинт публичный, см. auth/router.ts)
// — отдаёт имена/email по venueId. Лимит не защищает от перебора самого
// venueId, но хотя бы не даёт вычитать всю базу заведений массово.
export const pinCandidatesRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTests,
  keyGenerator: clientKey,
  message: { error: 'Слишком много запросов, попробуйте позже' },
});
