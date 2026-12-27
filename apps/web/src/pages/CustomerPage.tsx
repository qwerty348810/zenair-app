import { useMemo } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { customerCardSchema, type CustomerCard } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch } from '../lib/api';
import { QuoteStatusBadge } from '../components/QuoteStatusBadge';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * Карточка клиента — все обращения одного человека в одном месте. Раньше
 * каждое КП заводило нового «клиента», и повторную продажу (второй
 * кондиционер, сервис) не с чем было связать.
 */
export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const customerId = Number(id);
  const { accessToken } = useAuth();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['customers', customerId],
    queryFn: async (): Promise<CustomerCard> => {
      const raw = await apiFetch<unknown>(`/customers/${customerId}`, { accessToken: accessToken ?? undefined });
      return customerCardSchema.parse(raw);
    },
    enabled: accessToken != null && Number.isFinite(customerId),
  });

  const totals = useMemo(() => {
    if (!data) return null;
    const accepted = data.quotes.filter((q) => q.status === 'ACCEPTED');
    return {
      count: data.quotes.length,
      acceptedCount: accepted.length,
      acceptedSum: accepted.reduce((sum, q) => sum + q.total, 0),
    };
  }, [data]);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3">
        <h1 className="text-lg font-semibold text-brand">Клиент</h1>
        <NavLink to="/history" className="text-sm font-medium text-gray-600 hover:text-brand">
          ← К истории
        </NavLink>
      </header>

      <main className="flex-1 p-4">
        {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
        {isError && <p className="text-sm text-red-600">Не удалось загрузить клиента</p>}

        {data && totals && (
          <div className="mx-auto max-w-2xl space-y-4">
            <div className="rounded-lg border border-gray-200 p-4">
              <p className="text-lg font-semibold text-gray-900">{data.name}</p>
              <a
                href={`tel:${data.phone.replace(/[^\d+]/g, '')}`}
                className="mt-1 inline-block text-sm font-medium text-brand"
              >
                {data.phone}
              </a>
              {data.address && <p className="mt-1 text-sm text-gray-600">{data.address}</p>}
              {data.notes && (
                <p className="mt-3 rounded bg-panel/40 p-2 text-sm text-gray-800">{data.notes}</p>
              )}
            </div>

            <div className="flex flex-wrap gap-3 text-sm">
              <div className="flex-1 rounded-lg border border-gray-200 p-3">
                <p className="text-xs text-gray-500">Обращений</p>
                <p className="text-lg font-semibold text-gray-900">{totals.count}</p>
              </div>
              <div className="flex-1 rounded-lg border border-gray-200 p-3">
                <p className="text-xs text-gray-500">Принято</p>
                <p className="text-lg font-semibold text-gray-900">{totals.acceptedCount}</p>
              </div>
              <div className="flex-1 rounded-lg border border-gray-200 p-3">
                <p className="text-xs text-gray-500">На сумму</p>
                <p className="text-lg font-semibold text-gray-900">{totals.acceptedSum} BYN</p>
              </div>
            </div>

            <div>
              <p className="pb-2 text-xs font-semibold text-gray-500">История обращений</p>
              <ul className="space-y-2">
                {data.quotes.map((quote) => (
                  <li key={quote.id}>
                    <NavLink
                      to={`/history/${quote.id}`}
                      className="block rounded border border-gray-200 p-3 text-sm hover:border-brand hover:bg-panel"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                        <span className="font-medium text-gray-900">КП №{quote.id}</span>
                        <span className="font-semibold text-gray-900">{quote.total} BYN</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-gray-500">
                        <span>
                          {formatDate(quote.createdAt)}
                          {quote.managerName ? ` · ${quote.managerName}` : ''}
                        </span>
                        <QuoteStatusBadge status={quote.status} />
                      </div>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
