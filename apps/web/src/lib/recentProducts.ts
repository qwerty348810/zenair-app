// Недавно добавленные менеджером модели — в сезон почти все продажи идут по
// десятку моделей, и каждый раз искать их заново незачем. Храним только id
// (как черновик КП, см. quoteDraft.ts): цена и фото берутся из актуального
// каталога, а id, которых в нём больше нет, отсеиваются при отображении.

const LIMIT = 8;

// Ключ с managerId — на общем устройстве (терминал, вход по PIN) «недавние»
// одного сотрудника не должны подсказываться другому, см. quoteDraft.ts.
function recentKey(managerId: number): string {
  return `zenair-recent-products:${managerId}`;
}

export function loadRecentProductIds(managerId: number): number[] {
  try {
    const raw = localStorage.getItem(recentKey(managerId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is number => typeof id === 'number');
  } catch {
    return [];
  }
}

export function rememberProductId(managerId: number, productId: number): void {
  try {
    const next = [productId, ...loadRecentProductIds(managerId).filter((id) => id !== productId)];
    localStorage.setItem(recentKey(managerId), JSON.stringify(next.slice(0, LIMIT)));
  } catch {
    // Приватный режим/переполненная квота — «недавние» просто не сохранятся.
  }
}
