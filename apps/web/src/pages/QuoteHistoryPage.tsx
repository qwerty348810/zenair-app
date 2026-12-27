import { useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import type { QuoteStatus } from '@zenair/shared';
import { useQuoteHistory } from '../hooks/useQuoteHistory';
import { downloadQuoteHistoryCsv } from '../lib/quoteHistoryCsv';
import { QUOTE_STATUS_LABELS, QuoteStatusBadge } from '../components/QuoteStatusBadge';

// Порядок в выпадающем списке — по ходу жизни КП, а не алфавитный.
const QUOTE_STATUS_ORDER: QuoteStatus[] = ['SENT', 'VIEWED', 'ACCEPTED', 'DECLINED'];

function formatQuoteDate(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// История КП — документы заведения (см. ARCHITECTURE.md), доступна любому
// авторизованному сотруднику, не только тому, кто создавал. Каждая строка
// ведёт на QuoteDetailPage — просмотр/повторное скачивание из сохранённого
// снепшота (Этап 11.10).
export default function QuoteHistoryPage() {
  const { data: quotes, isLoading, isError } = useQuoteHistory();
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [manager, setManager] = useState('');
  const [status, setStatus] = useState<QuoteStatus | ''>('');

  // По managerEmail (всегда есть, в отличие от managerName) — уникальный
  // ключ для фильтра и <option value>, managerName только для подписи.
  const managerOptions = useMemo(() => {
    if (!quotes) return [];
    const byEmail = new Map<string, string>();
    for (const q of quotes) {
      if (!byEmail.has(q.managerEmail)) byEmail.set(q.managerEmail, q.managerName || q.managerEmail);
    }
    return [...byEmail.entries()].sort((a, b) => a[1].localeCompare(b[1], 'ru'));
  }, [quotes]);

  // Фильтрация на клиенте — GET /api/quotes уже отдаёт всю историю
  // заведения одним запросом (см. useQuoteHistory), отдельный поисковый
  // эндпоинт ради этого не заводили: на масштабе "сотни КП" фильтрация по
  // уже загруженному массиву не заметна, а бэк и схема остаются проще.
  const filtered = useMemo(() => {
    if (!quotes) return quotes;
    const query = search.trim().toLowerCase();
    const from = dateFrom ? new Date(dateFrom) : null;
    // Конец дня, включительно — иначе КП, созданные в день dateTo, отфильтровались бы.
    const to = dateTo ? new Date(`${dateTo}T23:59:59.999`) : null;

    return quotes.filter((q) => {
      const matchesQuery =
        query === '' || q.clientName.toLowerCase().includes(query) || q.clientPhone.toLowerCase().includes(query);
      const createdAt = new Date(q.createdAt);
      const matchesFrom = !from || createdAt >= from;
      const matchesTo = !to || createdAt <= to;
      const matchesManager = manager === '' || q.managerEmail === manager;
      const matchesStatus = status === '' || q.status === status;
      return matchesQuery && matchesFrom && matchesTo && matchesManager && matchesStatus;
    });
  }, [quotes, search, dateFrom, dateTo, manager, status]);

  const hasFilters = search.trim() !== '' || dateFrom !== '' || dateTo !== '' || manager !== '' || status !== '';

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3">
        <h1 className="text-lg font-semibold text-brand">История КП</h1>
        <NavLink to="/" className="text-sm font-medium text-gray-600 hover:text-brand">
          ← В приложение
        </NavLink>
      </header>

      <main className="flex-1 p-4">
        <div className="mx-auto max-w-3xl space-y-3">
          {quotes && quotes.length > 0 && (
            <div className="flex flex-wrap items-end gap-2 rounded border border-gray-200 p-3">
              <div className="flex-1 min-w-[160px]">
                <label htmlFor="history-search" className="block text-xs font-medium text-gray-600">
                  Имя или телефон
                </label>
                <input
                  id="history-search"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="history-date-from" className="block text-xs font-medium text-gray-600">
                  С
                </label>
                <input
                  id="history-date-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="mt-1 rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="history-date-to" className="block text-xs font-medium text-gray-600">
                  По
                </label>
                <input
                  id="history-date-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="mt-1 rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="history-status" className="block text-xs font-medium text-gray-600">
                  Статус
                </label>
                <select
                  id="history-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as QuoteStatus | '')}
                  className="mt-1 rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
                >
                  <option value="">Все</option>
                  {QUOTE_STATUS_ORDER.map((value) => (
                    <option key={value} value={value}>
                      {QUOTE_STATUS_LABELS[value]}
                    </option>
                  ))}
                </select>
              </div>
              {managerOptions.length > 1 && (
                <div>
                  <label htmlFor="history-manager" className="block text-xs font-medium text-gray-600">
                    Менеджер
                  </label>
                  <select
                    id="history-manager"
                    value={manager}
                    onChange={(e) => setManager(e.target.value)}
                    className="mt-1 rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
                  >
                    <option value="">Все</option>
                    {managerOptions.map(([email, label]) => (
                      <option key={email} value={email}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setDateFrom('');
                    setDateTo('');
                    setManager('');
                    setStatus('');
                  }}
                  className="rounded px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-panel"
                >
                  Сбросить
                </button>
              )}
              {/* Экспортирует filtered, а не весь quotes — «то, что вижу на
                  экране» согласуется с тем, что попадает в файл. */}
              {filtered && filtered.length > 0 && (
                <button
                  type="button"
                  onClick={() => downloadQuoteHistoryCsv(filtered)}
                  className="rounded px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-panel"
                >
                  Скачать CSV
                </button>
              )}
            </div>
          )}

          {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
          {isError && <p className="text-sm text-red-600">Не удалось загрузить историю</p>}

          {quotes && quotes.length === 0 && <p className="text-sm text-gray-500">КП пока не выдавались</p>}

          {filtered && filtered.length === 0 && quotes && quotes.length > 0 && (
            <p className="text-sm text-gray-500">Ничего не найдено по этим условиям</p>
          )}

          {filtered && filtered.length > 0 && (
            <ul className="space-y-2">
              {filtered.map((quote) => (
                <li key={quote.id}>
                  <NavLink
                    to={`/history/${quote.id}`}
                    className="block rounded border border-gray-200 p-3 text-sm hover:border-brand hover:bg-panel"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <p className="font-medium text-gray-900">{quote.clientName}</p>
                      <p className="font-semibold text-gray-900">{quote.total} BYN</p>
                    </div>
                    <div className="mt-1 flex flex-wrap justify-between gap-x-4 text-gray-500">
                      <span>{quote.clientPhone}</span>
                      <span>{formatQuoteDate(quote.createdAt)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-gray-400">{quote.managerName || quote.managerEmail}</p>
                      <QuoteStatusBadge status={quote.status} />
                    </div>
                  </NavLink>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </div>
  );
}
