import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';

const tabs = [
  { to: '/admin/venues', label: 'Заведения' },
  { to: '/admin/users', label: 'Пользователи' },
  { to: '/admin/sync', label: 'Синк каталога' },
  { to: '/admin/installation-works', label: 'Монтажные работы' },
];

export default function AdminLayout() {
  const { logout } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-white">
      {/* flex-col + sm:flex-row — в ряд с длинным заголовком и двумя ссылками
          не помещается на телефоне (flex по умолчанию не переносит строки и
          не сжимает контент), из-за чего вся страница растягивалась шире
          вьюпорта и уезжала вбок. На узких экранах заголовок и ссылки — друг
          под другом. */}
      <header className="flex flex-col gap-2 border-b border-gray-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-base font-semibold text-brand sm:text-lg">ZenAir КП — панель управления</h1>
        <div className="flex items-center gap-4">
          <NavLink to="/" className="text-sm font-medium text-gray-600 hover:text-brand">
            ← В приложение
          </NavLink>
          <button type="button" onClick={() => void logout()} className="text-sm font-medium text-gray-600 hover:text-brand">
            Выйти
          </button>
        </div>
      </header>

      {/* overflow-x-auto + whitespace-nowrap — 4 вкладки не помещаются в ряд
          на телефоне; пусть скроллится сам список вкладок, а не вся страница. */}
      <nav className="flex gap-1 overflow-x-auto border-b border-gray-200 bg-panel px-4 py-1">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              `whitespace-nowrap rounded px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-white text-brand shadow' : 'text-gray-700 hover:bg-white/60'}`
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>

      <main className="flex-1 p-4">
        <Outlet />
      </main>
    </div>
  );
}
