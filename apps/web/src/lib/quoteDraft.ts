import type { WorkOverride } from '../components/InstallationPanel';

// Черновик конструктора КП — если менеджер собрал половину КП (кондиционеры,
// монтаж, данные заказчика) и случайно обновил страницу/закрыл вкладку,
// раньше всё терялось безвозвратно. Храним не сам Product целиком (цены/фото
// могли устаться устареть между сессиями), а только productId — при
// восстановлении пересобираем items из уже загруженного актуального
// каталога (см. HomePage.tsx), позиции без совпадения в каталоге просто
// пропускаются, а не падают с ошибкой.
export interface QuoteDraft {
  items: { productId: number; qty: number }[];
  workOverrides: Record<string, WorkOverride>;
  discountPercent: number;
  prepaymentPercent: number;
  deliveryDays: number;
  workDays: number;
  bannerId: string | null;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  clientNotes: string;
}

// Ключ с managerId — общий браузер (терминал, «Новый заказ» через ту же
// refresh-cookie, см. ARCHITECTURE.md) не должен подсовывать одному
// сотруднику черновик, начатый другим после входа по PIN.
function draftKey(managerId: number): string {
  return `zenair-quote-draft:${managerId}`;
}

export function loadQuoteDraft(managerId: number): QuoteDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(managerId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as QuoteDraft).items)) return null;
    return parsed as QuoteDraft;
  } catch {
    // Битый JSON (старая версия формата, ручное вмешательство и т.п.) —
    // просто как будто черновика не было, не роняем приложение.
    return null;
  }
}

export function saveQuoteDraft(managerId: number, draft: QuoteDraft): void {
  try {
    localStorage.setItem(draftKey(managerId), JSON.stringify(draft));
  } catch {
    // Приватный режим/переполненная квота localStorage — черновик просто не
    // сохранится в этот раз, не критично, не должно ломать сам конструктор КП.
  }
}

export function clearQuoteDraft(managerId: number): void {
  try {
    localStorage.removeItem(draftKey(managerId));
  } catch {
    // см. saveQuoteDraft — не критично.
  }
}

// Пустой ли черновик — есть смысл сохранять/восстанавливать, только если
// менеджер реально что-то успел ввести, иначе на каждой загрузке страницы
// с чистого листа писали бы в localStorage одни и те же дефолты.
export function isDraftEmpty(draft: QuoteDraft): boolean {
  return (
    draft.items.length === 0 &&
    draft.clientName === '' &&
    draft.clientPhone === '' &&
    draft.clientAddress === '' &&
    draft.clientNotes === ''
  );
}
