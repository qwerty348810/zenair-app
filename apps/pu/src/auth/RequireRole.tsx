import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { ROLE_RANK, type Role } from '@zenair/shared';
import { useAuth } from './AuthContext';

interface RequireRoleProps {
  minRole: Role;
  // См. modules.ts — раздел требует своего Venue (ADMIN/SUPER_ADMIN, при
  // всём их ранге ≥ MANAGER, venueId не имеют вообще).
  requiresVenue?: boolean;
  children: ReactNode;
}

// Ставить внутри <ProtectedRoute> — предполагает, что сессия уже проверена,
// здесь только проверка ранга роли (см. ROLE_RANK в packages/shared). Это
// UX-уровень (спрятать раздел/редиректнуть) — настоящая граница безопасности
// всегда на бэке (requireRole в apps/api).
//
// В отличие от apps/web (там RequireRole редиректит на "/", а "/" —
// обычный HomePage без ролевого гейта), в apps/pu под гейтом ВСЯ SPA:
// "/" — это index, который сам уходит в первый раздел puModules[0], тот
// снова под RequireRole. Клиентский <Navigate to="/"/> здесь зациклился бы.
// Поэтому при нехватке роли уводим полностью из этого бандла — обратно в
// основное приложение, а не пытаемся найти "безопасный" маршрут внутри ПУ.
export function RequireRole({ minRole, requiresVenue, children }: RequireRoleProps) {
  const { manager } = useAuth();
  const allowed =
    manager != null &&
    ROLE_RANK[manager.role] >= ROLE_RANK[minRole] &&
    (!requiresVenue || manager.venue != null);

  useEffect(() => {
    if (!allowed) {
      window.location.href = '/';
    }
  }, [allowed]);

  if (!allowed) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-white">
        <p className="text-gray-500">Недостаточно прав, переходим в приложение…</p>
      </main>
    );
  }

  return <>{children}</>;
}
