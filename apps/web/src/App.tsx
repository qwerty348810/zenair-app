import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { RequireRole } from './auth/RequireRole';
import LoginPage from './pages/LoginPage';
import HomePage from './pages/HomePage';

// Ленивая загрузка ПУ (см. PLAN.md, Этап 11) — обычные MANAGER/CLIENT
// никогда не заходят в /admin/*, поэтому не должны тянуть её код в свой бандл.
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'));
const VenuesPage = lazy(() => import('./pages/admin/VenuesPage'));
const UsersPage = lazy(() => import('./pages/admin/UsersPage'));
const SyncPage = lazy(() => import('./pages/admin/SyncPage'));
const InstallationWorksPage = lazy(() => import('./pages/admin/InstallationWorksPage'));
// Часть с управлением заведением (см. ARCHITECTURE.md) — отдельно от /admin/*
// (служебная часть), т.к. скоуп не по роли, а по владению своим заведением.
const VenueLayout = lazy(() => import('./pages/venue/VenueLayout'));
const VenueProfilePage = lazy(() => import('./pages/venue/VenueProfilePage'));
const VenueUsersPage = lazy(() => import('./pages/venue/VenueUsersPage'));
// История КП (Этап 11.9) — доступна любому авторизованному сотруднику,
// не только ролям ПУ, поэтому без RequireRole, просто под ProtectedRoute.
const QuoteHistoryPage = lazy(() => import('./pages/QuoteHistoryPage'));
const QuoteDetailPage = lazy(() => import('./pages/QuoteDetailPage'));
// Профиль (PIN для apps/terminal, см. ARCHITECTURE.md) — доступен любому
// авторизованному, тот же приём, что и /history.
const AccountPage = lazy(() => import('./pages/AccountPage'));
// КП по ссылке — единственная страница, которую открывает не сотрудник, а
// заказчик: вне ProtectedRoute (см. quotes/publicRouter.ts на бэке).
const PublicQuotePage = lazy(() => import('./pages/PublicQuotePage'));
// Карточка клиента — вся его история обращений (клиенты склеиваются по
// телефону при создании КП, см. quotes/router.ts).
const CustomerPage = lazy(() => import('./pages/CustomerPage'));

function AdminFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-white">
      <p className="text-gray-500">Загрузка…</p>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/q/:token"
          element={
            <Suspense fallback={<AdminFallback />}>
              <PublicQuotePage />
            </Suspense>
          }
        />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <HomePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <RequireRole minRole="SUPER_ADMIN">
                <Suspense fallback={<AdminFallback />}>
                  <AdminLayout />
                </Suspense>
              </RequireRole>
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="venues" replace />} />
          <Route path="venues" element={<VenuesPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="sync" element={<SyncPage />} />
          <Route path="installation-works" element={<InstallationWorksPage />} />
        </Route>
        <Route
          path="/venue"
          element={
            <ProtectedRoute>
              <RequireRole minRole="MANAGER">
                <Suspense fallback={<AdminFallback />}>
                  <VenueLayout />
                </Suspense>
              </RequireRole>
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="profile" replace />} />
          <Route path="profile" element={<VenueProfilePage />} />
          <Route path="users" element={<VenueUsersPage />} />
        </Route>
        <Route
          path="/history"
          element={
            <ProtectedRoute>
              <Suspense fallback={<AdminFallback />}>
                <QuoteHistoryPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/history/:id"
          element={
            <ProtectedRoute>
              <Suspense fallback={<AdminFallback />}>
                <QuoteDetailPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/clients/:id"
          element={
            <ProtectedRoute>
              <Suspense fallback={<AdminFallback />}>
                <CustomerPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/account"
          element={
            <ProtectedRoute>
              <Suspense fallback={<AdminFallback />}>
                <AccountPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
