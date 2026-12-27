import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { analyticsResponseSchema, venueListResponseSchema, type AnalyticsResponse, type Venue } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch } from '../lib/api';
import { AnalyticsDashboard } from '../components/AnalyticsDashboard';

function useAdminVenues() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['pu', 'admin', 'venues'],
    queryFn: async (): Promise<Venue[]> => {
      const data = await apiFetch<unknown>('/admin/venues', { accessToken: accessToken ?? undefined });
      return venueListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

function useAnalytics(venueId: number | null) {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['pu', 'analytics', 'admin', venueId],
    queryFn: async (): Promise<AnalyticsResponse> => {
      const path = venueId != null ? `/analytics?venueId=${venueId}` : '/analytics';
      const data = await apiFetch<unknown>(path, { accessToken: accessToken ?? undefined });
      return analyticsResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

// Общая аналитика (служебная часть, ADMIN+) — по умолчанию все заведения
// (?venueId= не передаём), выпадающий список даёт провалиться в одно
// конкретное (см. GET /api/analytics — та же ручка, что и у своей
// аналитики MANAGER, просто с явным venueId в query).
export default function AdminAnalyticsPage() {
  const [venueId, setVenueId] = useState<number | null>(null);
  const { data: venues } = useAdminVenues();
  const { data, isLoading, isError } = useAnalytics(venueId);

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="analytics-venue" className="mr-2 text-sm font-medium text-gray-700">
          Заведение
        </label>
        <select
          id="analytics-venue"
          value={venueId ?? ''}
          onChange={(e) => setVenueId(e.target.value === '' ? null : Number(e.target.value))}
          className="rounded border border-gray-300 px-2 py-1 text-sm"
        >
          <option value="">Все заведения</option>
          {venues?.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </div>

      {isLoading && <p className="text-sm text-gray-500">Загрузка…</p>}
      {isError && <p className="text-sm text-red-600">Не удалось загрузить аналитику</p>}
      {data && <AnalyticsDashboard data={data} />}
    </div>
  );
}
