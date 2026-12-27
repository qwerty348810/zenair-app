import { useRef, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useClickOutside } from '../lib/useClickOutside';

// Режимы главного экрана: КП, «Акция» и «Конструктор» (подбор модели по условиям).
export type HomeMode = 'quote' | 'promo' | 'constructor';

// Подпись пункта меню — куда переключит клик, а не в каком режиме сейчас
// находимся (иначе в режиме «Акция» пункт продолжал бы молча писать «Акция»,
// непонятно, как вернуться в КП).
const MODE_MENU_LABELS: Record<HomeMode, string> = {
  quote: 'Перейти в КП',
  promo: 'Перейти в Акцию',
  constructor: 'Перейти в Конструктор',
};
const MODE_ORDER: HomeMode[] = ['quote', 'promo', 'constructor'];

// Название текущего режима рядом с бургером: раньше понять, где находишься,
// можно было только открыв меню и прочитав, куда оно предлагает уйти.
const MODE_TITLES: Record<HomeMode, string> = {
  quote: 'КП',
  promo: 'Акция',
  constructor: 'Конструктор',
};

interface TopBarProps {
  onOpenInstallation: () => void;
  onOpenClient: () => void;
  mode: HomeMode;
  onSelectMode: (mode: HomeMode) => void;
  // Открыта ли соответствующая SidePanel прямо сейчас (overlay === 'installation'/'client'
  // в HomePage) — раньше TopBar этого не знал, кнопки были декоративно-голубыми всегда.
  // Теперь подсветка иконки означает «открыто», а не просто «эта кнопка есть».
  installationOpen: boolean;
  clientOpen: boolean;
}

function WrenchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.1 2.1a2 2 0 1 1-2.8-2.8l2.1-2.1z" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="20" y2="18" />
    </svg>
  );
}

function ClientIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
    </svg>
  );
}

const menuItemClass =
  'block whitespace-nowrap px-4 py-2 text-left text-sm font-medium text-gray-800 hover:bg-menu';

// Иконка + подпись под ней вместо квадратной кнопки-плашки с фоном bg-menu
// (жалоба на визуал — плашки выглядели как 2 равнозначных таба без подписи).
// isActive — открыта ли сейчас соответствующая SidePanel, единственный
// случай подсветки акцентным (раньше цвет был постоянным декором).
function NavItem({
  icon,
  label,
  isActive,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={isActive}
      title={label}
      className={`flex w-16 flex-col items-center gap-0.5 rounded py-1 ${isActive ? 'text-brand' : 'text-gray-500 hover:text-gray-700'}`}
    >
      {icon}
      <span className={`text-[11px] leading-none ${isActive ? 'font-semibold text-brand' : ''}`}>
        {label}
      </span>
    </button>
  );
}

export function TopBar({
  onOpenInstallation,
  onOpenClient,
  mode,
  onSelectMode,
  installationOpen,
  clientOpen,
}: TopBarProps) {
  const { manager } = useAuth();
  // Служебная часть ПУ (Этап 11.3/11.6) — ADMIN/SUPER_ADMIN, кросс-заведенческая.
  const isAdmin = manager?.role === 'ADMIN' || manager?.role === 'SUPER_ADMIN';
  // Старая ПУ (/admin) сужена до SUPER_ADMIN — см. PROGRESS.md, ADMIN
  // теперь работает через новую /pu, ссылка на старую ему больше не нужна.
  const isSuperAdmin = manager?.role === 'SUPER_ADMIN';
  // Управление заведением (Этап 11.4/11.5) — только MANAGER, скоуп venueId.
  // ADMIN/SUPER_ADMIN сюда не пускаем: у них нет venueId, /venue для них
  // бессмысленен (см. ARCHITECTURE.md — они видят всё через служебную часть).
  const isManager = manager?.role === 'MANAGER';

  // «Акция» переехала сюда из отдельной иконки в общем ряду (редизайн —
  // не нравился визуал переключателя рядом с «Монтаж»/«Заказчик»,
  // см. PROGRESS.md). «История»/«Панель управления»/«Моё заведение» тут же
  // были и раньше — редкая навигация, не на каждый КП.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useClickOutside(menuRef, () => setMenuOpen(false));

  return (
    // Полоса фона — на всю ширину экрана, а содержимое внутри — в той же
    // колонке max-w-md, что и сам контент КП (см. HomePage.tsx, <main>) —
    // на десктопе кнопки не разъезжаются к краям широкого окна, а держатся
    // у краёв карточки с контентом.
    <header className="border-b border-gray-200 bg-panel px-3 py-2">
      <div className="mx-auto flex max-w-md items-center justify-between gap-2">
        {/* Слева/справа — фиксированная ширина w-16 (совпадает с NavItem), чтобы
          бургер по центру не съезжал, когда в режиме «Акция» этих кнопок нет. */}
        <div className="flex w-16 items-center">
          {mode === 'quote' && (
            <NavItem
              icon={<WrenchIcon />}
              label="Монтаж"
              isActive={installationOpen}
              onClick={onOpenInstallation}
            />
          )}
        </div>

        <div className="flex flex-1 items-center justify-center gap-1.5">
          <span className="text-sm font-semibold text-gray-800">{MODE_TITLES[mode]}</span>
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label="Меню"
              title="Меню"
              // hover:bg-white (не bg-panel) — сама шапка теперь серая (bg-panel),
              // тем же цветом ховер был бы не виден.
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-gray-500 hover:bg-white hover:text-gray-700"
            >
              <MenuIcon />
            </button>
            {menuOpen && (
              <div className="absolute left-1/2 top-full z-10 mt-1 -translate-x-1/2 overflow-hidden rounded border border-gray-200 bg-white shadow-lg">
                {MODE_ORDER.filter((m) => m !== mode).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      onSelectMode(m);
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 whitespace-nowrap px-4 py-2 text-left text-sm font-medium text-gray-800 hover:bg-menu"
                  >
                    {MODE_MENU_LABELS[m]}
                  </button>
                ))}
                <div className="border-t border-gray-100" />
                <NavLink to="/history" className={menuItemClass} onClick={() => setMenuOpen(false)}>
                  История
                </NavLink>
                <NavLink to="/account" className={menuItemClass} onClick={() => setMenuOpen(false)}>
                  Мой профиль
                </NavLink>
                {(isAdmin || isManager) && (
                  // /pu — отдельный SPA-бандл (apps/pu), не роут этого приложения
                  // (см. app.ts: раздаётся под /pu своим index.html) — обычная
                  // ссылка, не NavLink, переход должен быть полной навигацией.
                  <a href="/pu" className={menuItemClass} onClick={() => setMenuOpen(false)}>
                    Панель управления (новая)
                  </a>
                )}
                {isSuperAdmin && (
                  <NavLink to="/admin" className={menuItemClass} onClick={() => setMenuOpen(false)}>
                    Панель управления (старая)
                  </NavLink>
                )}
                {isManager && (
                  <NavLink to="/venue" className={menuItemClass} onClick={() => setMenuOpen(false)}>
                    Моё заведение
                  </NavLink>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex w-16 items-center justify-end">
          {mode === 'quote' && (
            <NavItem
              icon={<ClientIcon />}
              label="Заказчик"
              isActive={clientOpen}
              onClick={onOpenClient}
            />
          )}
        </div>
      </div>
    </header>
  );
}
