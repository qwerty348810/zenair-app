import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import type { Role } from '@zenair/shared';
import { useAuth } from './auth/AuthContext';
import { getGroupedVisibleModules } from './modules';
import { LogoutIcon, MenuIcon } from './icons';

const ROLE_LABELS: Record<Role, string> = {
  CLIENT: 'Клиент (сотрудник)',
  INSTALLER: 'Монтажник',
  MANAGER: 'Менеджер',
  ADMIN: 'Админ',
  SUPER_ADMIN: 'Супер-админ',
};

// Общий каркас ПУ — сайдбар вместо ленты вкладок (см. решение по TopBar в
// apps/web: там ленту вкладок пришлось прятать в выпадающее «Меню», потому
// что на телефоне она не помещается). Один Layout вместо двух почти
// одинаковых AdminLayout/VenueLayout из apps/web — разделы фильтруются по
// роли из одного реестра (modules.ts), а не разносятся по отдельным шеллам.
//
// Иконки + заголовки секций + профиль внизу — по образцу типового
// desktop-сайдбара (shadcn/ui sidebar-блоки), на которые пользователь
// сослался: реестр модулей вырос до 9 пунктов и сплошной список без
// визуальных якорей стал однообразным. Org-switcher и бейджи-счётчики из
// референса сюда не пошли — у нас одно приложение (переключать нечего) и
// нет системы уведомлений с числом непрочитанного.
//
// Ниже md сайдбар был задуман как «desktop-first, мобильный кейс подождёт»,
// но это сломало не только вёрстку — на узком экране main (flex-1 без
// min-w-0) не сжимался под таблицу и растягивал body шире вьюпорта, а любой
// fixed-оверлей (см. ConfirmModal) на таком странице центрируется уже не по
// видимой области экрана, а по итоговому — сдвинутому — layout-вьюпорту:
// пользователь видел серую подложку модалки, но сам диалог с кнопками
// «Да»/«Отмена» был вне экрана и не нажимался. Поэтому сайдбар теперь
// off-canvas drawer на <md (открывается по бургеру, закрывается по клику
// на пункт меню или на подложку), а main получил min-w-0, чтобы сам не
// раздувал документ вширь.
export default function Layout() {
  const { manager, logout } = useAuth();
  const groups = getGroupedVisibleModules(manager);
  const displayName = manager?.name || manager?.email || '';
  const initial = displayName.charAt(0).toUpperCase() || '?';
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-white">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 md:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}
      {/* sticky+h-screen+свой overflow — без этого aside растягивался (align-items:
          stretch по умолчанию) до высоты main, и когда правая колонка длиннее экрана
          (например, таблица «Пользователи»), при скролле страницы вниз пункты меню
          уезжали за край, а под ними оставалась голая заливка bg-panel до конца main.
          На <md aside фиксирован и выезжает по translate-x — сам по себе не влияет
          на ширину документа, в отличие от прежнего flex-shrink-0 в потоке. */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-screen w-60 flex-shrink-0 flex-col overflow-y-auto border-r border-gray-200 bg-panel transition-transform duration-200 md:sticky md:top-0 md:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="px-4 py-4">
          <p className="text-sm font-semibold text-brand">ZenAir</p>
          <p className="text-xs text-gray-500">Панель управления</p>
        </div>
        <nav className="flex-1 space-y-4 px-2">
          {groups.map((g) => (
            <div key={g.group}>
              <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{g.label}</p>
              <div className="space-y-1">
                {g.items.map((m) => (
                  <NavLink
                    key={m.slug}
                    to={m.path}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded px-3 py-2 text-sm font-medium ${isActive ? 'bg-white text-brand shadow' : 'text-gray-700 hover:bg-white/60'}`
                    }
                  >
                    <m.icon className="shrink-0" />
                    {m.title}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-gray-200 px-2 py-3">
          <a href="/" className="mb-2 block rounded px-3 py-2 text-sm font-medium text-gray-600 hover:bg-white/60">
            ← В приложение
          </a>
          <div className="flex items-center gap-2 rounded px-2 py-1.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">
              {initial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-gray-800">{displayName}</p>
              {manager && <p className="truncate text-xs text-gray-500">{ROLE_LABELS[manager.role]}</p>}
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Выйти"
              title="Выйти"
              className="shrink-0 rounded p-1.5 text-gray-500 hover:bg-white hover:text-gray-800"
            >
              <LogoutIcon />
            </button>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3 md:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Открыть меню"
            className="rounded p-1.5 text-gray-600 hover:bg-panel"
          >
            <MenuIcon />
          </button>
          <p className="text-sm font-semibold text-brand">ZenAir</p>
        </div>
        <main className="min-w-0 flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
