import { useMutation } from '@tanstack/react-query';
import { promoSchema, type PromoCreateInput, type Promo } from '@zenair/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

export function useCreatePromo() {
  const { accessToken } = useAuth();

  return useMutation({
    mutationFn: async (input: PromoCreateInput): Promise<Promo> => {
      const data = await apiFetch<unknown>('/promos', {
        method: 'POST',
        body: JSON.stringify(input),
        accessToken: accessToken ?? undefined,
      });
      return promoSchema.parse(data);
    },
  });
}
