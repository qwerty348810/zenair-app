import { useQuery } from '@tanstack/react-query';
import { quoteDetailSchema, type QuoteDetail } from '@zenair/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

export function useQuoteDetail(id: number) {
  const { accessToken } = useAuth();

  return useQuery({
    queryKey: ['quotes', id],
    queryFn: async (): Promise<QuoteDetail> => {
      const data = await apiFetch<unknown>(`/quotes/${id}`, { accessToken: accessToken ?? undefined });
      return quoteDetailSchema.parse(data);
    },
    enabled: accessToken != null && Number.isFinite(id),
  });
}
