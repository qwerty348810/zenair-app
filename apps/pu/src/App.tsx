import { Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { RequireRole } from './auth/RequireRole';
import { useAuth } from './auth/AuthContext';
import Layout from './Layout';
import LoginPage from './pages/LoginPage';
import { puModules, getVisibleModules } from './modules';

function ModuleFallback() {
  return <p className="text-sm text-gray-500">Загрузка…</p>;
}

// "/" раньше вела на puModules[0].path безусловно — для ролей, которым
// первый по списку раздел не подходит (ADMIN/SUPER_ADMIN не видят
// venue-scoped "Моё заведение", см. modules.ts requiresVenue), это гоняло
// через RequireRole, который для отсутствия прав уводит из бандла целиком
// (window.location.href = '/'), то есть такая роль вообще не могла попасть
// в /pu. Редиректим на первый раздел, реально доступный текущей роли.
function IndexRedirect() {
  const { manager } = useAuth();
  const [first] = getVisibleModules(manager);
  return <Navigate to={first ? first.path : puModules[0].path} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<IndexRedirect />} />
          {puModules.map((m) => {
            const Component = m.component;
            return (
              <Route
                key={m.slug}
                path={m.path}
                element={
                  <RequireRole minRole={m.minRole} requiresVenue={m.requiresVenue}>
                    <Suspense fallback={<ModuleFallback />}>
                      <Component />
                    </Suspense>
                  </RequireRole>
                }
              />
            );
          })}
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
