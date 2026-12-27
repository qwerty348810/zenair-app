import { useQuery } from '@tanstack/react-query';
import { analyticsResponseSchema, type AnalyticsResponse } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch } from '../lib/api';
import { AnalyticsDashboard } from '../components/AnalyticsDashboard';

function useAnalytics() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['pu', 'analytics', 'own'],
    queryFn: async (): Promise<AnalyticsResponse> => {
      const data = await apiFetch<unknown>('/analytics', { accessToken: accessToken ?? undefined });
      return analyticsResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}

// Своя аналитика (venue-scoped, см. ARCHITECTURE.md) — бэк сам берёт venueId
// из req.manager.venueId, без выбора: MANAGER видит только своё заведение,
// топ заведений тут всегда пуст (см. GET /api/analytics).
export default function AnalyticsPage() {
  const { data, isLoading, isError } = useAnalytics();

  if (isLoading) {
    return <p className="text-sm text-gray-500">Загрузка…</p>;
  }

  if (isError || !data) {
    return <p className="text-sm text-red-600">Не удалось загрузить аналитику</p>;
  }

  return <AnalyticsDashboard data={data} />;
}
