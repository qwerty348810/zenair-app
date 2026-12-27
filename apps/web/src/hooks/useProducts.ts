import { useQuery } from '@tanstack/react-query';
import { productListResponseSchema, type Product } from '@zenair/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

export function useProducts() {
  const { accessToken } = useAuth();

  return useQuery({
    queryKey: ['products'],
    queryFn: async (): Promise<Product[]> => {
      const data = await apiFetch<unknown>('/products', { accessToken: accessToken ?? undefined });
      return productListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}
