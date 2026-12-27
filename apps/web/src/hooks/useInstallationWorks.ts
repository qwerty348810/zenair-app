import { useQuery } from '@tanstack/react-query';
import { installationWorkListResponseSchema, type InstallationWork } from '@zenair/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

export function useInstallationWorks() {
  const { accessToken } = useAuth();

  return useQuery({
    queryKey: ['installation-works'],
    queryFn: async (): Promise<InstallationWork[]> => {
      const data = await apiFetch<unknown>('/installation-works', { accessToken: accessToken ?? undefined });
      return installationWorkListResponseSchema.parse(data);
    },
    enabled: accessToken != null,
  });
}
