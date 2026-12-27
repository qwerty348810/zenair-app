// Привязка устройства к заведению (см. ARCHITECTURE.md — «Терминал»): один
// раз через обычный логин MANAGER (POST /auth/terminal-bind), дальше живёт
// в localStorage — сотрудники входят по PIN, не набирая email/пароль заново.
const STORAGE_KEY = 'zenair-terminal-binding';

export interface TerminalBinding {
  venueId: number;
  venueName: string;
}

export function getTerminalBinding(): TerminalBinding | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as TerminalBinding;
    return typeof parsed.venueId === 'number' && typeof parsed.venueName === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

export function setTerminalBinding(binding: TerminalBinding): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(binding));
}

export function clearTerminalBinding(): void {
  localStorage.removeItem(STORAGE_KEY);
}
