import { useMutation } from '@tanstack/react-query';
import { quoteSchema, type QuoteCreateInput, type Quote } from '@zenair/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

export function useCreateQuote() {
  const { accessToken } = useAuth();

  return useMutation({
    mutationFn: async (input: QuoteCreateInput): Promise<Quote> => {
      const data = await apiFetch<unknown>('/quotes', {
        method: 'POST',
        body: JSON.stringify(input),
        accessToken: accessToken ?? undefined,
      });
      return quoteSchema.parse(data);
    },
  });
}
