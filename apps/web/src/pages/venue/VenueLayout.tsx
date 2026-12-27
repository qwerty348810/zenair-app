import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';

const tabs = [
  { to: '/venue/profile', label: 'Моё заведение' },
  { to: '/venue/users', label: 'Сотрудники' },
];

export default function VenueLayout() {
  const { logout } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-white">
      {/* См. AdminLayout — тот же фикс: flex-col на мобиле, иначе заголовок +
          ссылки не помещаются в ряд и вся страница уезжает вбок. */}
      <header className="flex flex-col gap-2 border-b border-gray-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-base font-semibold text-brand sm:text-lg">ZenAir КП — моё заведение</h1>
        <div className="flex items-center gap-4">
          <NavLink to="/" className="text-sm font-medium text-gray-600 hover:text-brand">
            ← В приложение
          </NavLink>
          <button type="button" onClick={() => void logout()} className="text-sm font-medium text-gray-600 hover:text-brand">
            Выйти
          </button>
        </div>
      </header>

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
