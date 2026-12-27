import { useMutation, useQueryClient } from '@tanstack/react-query';
import { productSchema, type Product } from '@zenair/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

export function useUpdateProductPrice() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ productId, price }: { productId: number; price: number }): Promise<Product> => {
      const data = await apiFetch<unknown>(`/admin/products/${productId}`, {
        method: 'PATCH',
        body: JSON.stringify({ price }),
        accessToken: accessToken ?? undefined,
      });
      return productSchema.parse(data);
    },
    onSuccess: (updated) => {
      // Подменяем товар в кэше каталога, а не инвалидируем — список в
      // «Добавить кондиционер» и промо-режиме сразу видит новую цену без
      // повторного запроса.
      queryClient.setQueryData<Product[]>(['products'], (prev) => prev?.map((p) => (p.id === updated.id ? updated : p)));
    },
  });
}
