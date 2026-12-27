import { useQuery } from '@tanstack/react-query';
import { venueSchema, type Venue } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { apiFetch } from '../lib/api';

// Живой запрос вместо manager.venue из ответа /auth/login|refresh — тот
// снимок кладётся в React-состояние один раз при входе/тихом рефреше и не
// обновляется сам, поэтому лого/баннер, загруженные в ПУ (apps/pu, другое
// приложение) в уже открытой вкладке apps/web не появлялись ни в шапке, ни
// в предпросмотре КП без повторного логина. TanStack Query по умолчанию
// перезапрашивает при возврате фокуса на вкладку — этого достаточно, чтобы
// увидеть свежую картинку, вернувшись из ПУ.
// retry: false — для ADMIN/SUPER_ADMIN эндпоинт закономерно отвечает 404
// (нет своего заведения), это не временная ошибка, повторять не нужно.
export function useVenue() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: ['venue'],
    queryFn: async (): Promise<Venue> => {
      const data = await apiFetch<unknown>('/venue', { accessToken: accessToken ?? undefined });
      return venueSchema.parse(data);
    },
    enabled: accessToken != null,
    retry: false,
  });
}
