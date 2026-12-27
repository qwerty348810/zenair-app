import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { ROLE_RANK, type Role } from '@zenair/shared';
import { useAuth } from './AuthContext';

interface RequireRoleProps {
  minRole: Role;
  children: ReactNode;
}

// Ставить внутри <ProtectedRoute> — предполагает, что сессия уже проверена,
// здесь только проверка ранга роли (см. ROLE_RANK в packages/shared). Это
// UX-уровень (спрятать пункт меню/редиректнуть) — настоящая граница
// безопасности всегда на бэке (requireRole в apps/api).
export function RequireRole({ minRole, children }: RequireRoleProps) {
  const { manager } = useAuth();

  if (!manager || ROLE_RANK[manager.role] < ROLE_RANK[minRole]) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
