import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from './AuthContext';

// В отличие от apps/pu (RequireRole, иерархия по рангу — minRole) здесь
// нужна ровно роль INSTALLER: она не «выше» и не «ниже» CLIENT/MANAGER по
// иерархии ролей, а сбоку — отдельная функция в организации (см.
// ARCHITECTURE.md, «Модель Job»). MANAGER/ADMIN сюда не пускаем — у них
// просто нет своих назначенных Job, это не про них.
//
// Как и в apps/pu: при нехватке роли уводим полностью из этого бандла — "/"
// здесь сам под этим же гейтом (нет "безопасного" маршрута внутри без роли),
// клиентский <Navigate to="/"/> зациклился бы.
export function RequireInstaller({ children }: { children: ReactNode }) {
  const { manager } = useAuth();
  const allowed = manager?.role === 'INSTALLER';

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
