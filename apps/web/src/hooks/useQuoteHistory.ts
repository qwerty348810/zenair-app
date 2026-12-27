import { useQuery } from '@tanstack/react-query';
import { quoteHistoryListResponseSchema, type QuoteHistoryItem } from '@zenair/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

export function useQuoteHistory() {
  const { accessToken } = useAuth();

  return useQuery({
    queryKey: ['quotes'],
    queryFn: async (): Promise<QuoteHistoryItem[]> => {
      const data = await apiFetch<unknown>('/quotes', { accessToken: accessToken ?? undefined });
      return quoteHistoryListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}
