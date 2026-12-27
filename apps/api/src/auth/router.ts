import { Router } from 'express';
import type { Role, Venue } from '@prisma/client';
import {
  loginSchema,
  pinSetSchema,
  pinLoginSchema,
  type AuthResponse,
  type Manager,
  type PinCandidate,
  type TerminalBindResponse,
} from '@zenair/shared';
import { prisma } from '../prisma';
import { asyncHandler } from '../asyncHandler';
import { comparePassword, hashPassword } from './password';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from './jwt';
import { setRefreshCookie, clearRefreshCookie, REFRESH_COOKIE_NAME } from './cookies';
import { requireAuth } from './middleware';
import { credentialsRateLimit, pinCandidatesRateLimit } from './rateLimit';

export const authRouter = Router();

// include: { venue: true } на всех трёх ручках ниже — фронт использует venue
// для шапки/печатного документа КП вместо захардкоженного COMPANY_INFO (см.
// CompanyHeader.tsx, HomePage.tsx). ADMIN/SUPER_ADMIN не привязаны к
// заведению — venue будет null, это ожидаемо.
type ManagerWithVenue = { id: number; email: string; name: string | null; role: Role; venue: Venue | null };

function toManager(record: ManagerWithVenue): Manager {
  return { id: record.id, email: record.email, name: record.name, role: record.role, venue: record.venue };
}

async function issueSession(managerId: number): Promise<{ accessToken: string; refreshToken: string }> {
  return { accessToken: signAccessToken(managerId), refreshToken: signRefreshToken(managerId) };
}

authRouter.post(
  '/login',
  credentialsRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const { email, password } = parsed.data;

    const manager = await prisma.manager.findUnique({ where: { email }, include: { venue: true } });
    const passwordOk = manager ? await comparePassword(password, manager.passwordHash) : false;
    if (!manager || !passwordOk) {
      // Специально не уточняем, что именно неверно — email или пароль.
      res.status(401).json({ error: 'Неверный email или пароль' });
      return;
    }
    if (!manager.active) {
      res.status(401).json({ error: 'Учётная запись отключена' });
      return;
    }

    const { accessToken, refreshToken } = await issueSession(manager.id);
    setRefreshCookie(res, refreshToken);
    const body: AuthResponse = { accessToken, manager: toManager(manager) };
    res.json(body);
  }),
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const token = (req.cookies as Record<string, string | undefined> | undefined)?.[REFRESH_COOKIE_NAME];
    const managerId = token ? verifyRefreshToken(token) : null;
    if (!managerId) {
      clearRefreshCookie(res);
      res.status(401).json({ error: 'Сессия истекла, войдите заново' });
      return;
    }

    const manager = await prisma.manager.findUnique({ where: { id: managerId }, include: { venue: true } });
    if (!manager || !manager.active) {
      clearRefreshCookie(res);
      res.status(401).json({ error: 'Сессия истекла, войдите заново' });
      return;
    }

    const { accessToken, refreshToken } = await issueSession(manager.id);
    setRefreshCookie(res, refreshToken);
    const body: AuthResponse = { accessToken, manager: toManager(manager) };
    res.json(body);
  }),
);

authRouter.post('/logout', (_req, res) => {
  clearRefreshCookie(res);
  res.status(204).end();
});

// Терминал (apps/terminal, см. ARCHITECTURE.md — «Терминал») привязывается
// к заведению один раз обычным логином MANAGER — не создаёт сессию (никаких
// токенов/cookie), только отдаёт venueId/venueName, чтобы устройство
// запомнило их локально и дальше показывало список сотрудников для входа по
// PIN. ADMIN/SUPER_ADMIN нарочно не пускаем — у них нет своего venueId,
// привязывать терминал не к чему.
authRouter.post(
  '/terminal-bind',
  credentialsRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const { email, password } = parsed.data;

    const manager = await prisma.manager.findUnique({ where: { email } });
    const passwordOk = manager ? await comparePassword(password, manager.passwordHash) : false;
    if (!manager || !passwordOk || !manager.active) {
      res.status(401).json({ error: 'Неверный email или пароль' });
      return;
    }
    if (manager.role !== 'MANAGER' || manager.venueId == null) {
      res.status(403).json({ error: 'Привязать терминал может только менеджер заведения' });
      return;
    }

    const venue = await prisma.venue.findUnique({ where: { id: manager.venueId } });
    if (!venue) {
      res.status(404).json({ error: 'Заведение не найдено' });
      return;
    }

    const body: TerminalBindResponse = { venueId: venue.id, venueName: venue.name };
    res.json(body);
  }),
);

// Список «кто вы» на экране входа по PIN — только те, у кого PIN вообще
// задан (self-service, см. PATCH /api/auth/pin ниже). Без авторизации
// (терминал ещё не аутентифицирован в этот момент) — отдаёт только имя/email,
// не PII выше этого уровня. venueId уже известен устройству из terminal-bind.
authRouter.get(
  '/pin-candidates',
  pinCandidatesRateLimit,
  asyncHandler(async (req, res) => {
    const venueId = Number(req.query.venueId);
    if (!Number.isFinite(venueId)) {
      res.status(400).json({ error: 'Некорректный venueId' });
      return;
    }

    const candidates = await prisma.manager.findMany({
      where: { venueId, active: true, pin: { not: null } },
      orderBy: { email: 'asc' },
    });
    const body: PinCandidate[] = candidates.map((m) => ({ id: m.id, name: m.name, email: m.email }));
    res.json(body);
  }),
);

// Вход по PIN — сотрудник уже выбрал себя из pin-candidates (managerId), PIN
// проверяется только против его собственного хеша (не поиск владельца по
// PIN — см. schema.prisma, комментарий у Manager.pin). Дальше обычная сессия,
// как после /login.
authRouter.post(
  '/pin-login',
  credentialsRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = pinLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }
    const { managerId, pin } = parsed.data;

    const manager = await prisma.manager.findUnique({ where: { id: managerId }, include: { venue: true } });
    const pinOk = manager?.pin ? await comparePassword(pin, manager.pin) : false;
    if (!manager || !pinOk || !manager.active) {
      res.status(401).json({ error: 'Неверный PIN' });
      return;
    }

    const { accessToken, refreshToken } = await issueSession(manager.id);
    setRefreshCookie(res, refreshToken);
    const body: AuthResponse = { accessToken, manager: toManager(manager) };
    res.json(body);
  }),
);

// Самообслуживание — любая роль сама себе задаёт/меняет PIN (не даёт новых
// прав сверх уже имеющихся: pin-login выдаёт ту же сессию, что и обычный
// логин этого же аккаунта). Менеджер не назначает PIN другим — тот, кому
// нужен вход с терминала, один раз логинится сам (email/пароль, как обычно)
// и ставит себе PIN здесь.
authRouter.patch(
  '/pin',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = pinSetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
      return;
    }

    const pinHash = await hashPassword(parsed.data.pin);
    await prisma.manager.update({ where: { id: req.managerId }, data: { pin: pinHash } });
    res.status(204).end();
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const manager = await prisma.manager.findUnique({ where: { id: req.managerId }, include: { venue: true } });
    if (!manager) {
      res.status(401).json({ error: 'Требуется авторизация' });
      return;
    }
    res.json(toManager(manager));
  }),
);
