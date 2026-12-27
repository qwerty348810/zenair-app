import { lazy } from 'react';
import type { ComponentType, LazyExoticComponent } from 'react';
import { ROLE_RANK, type Manager, type Role } from '@zenair/shared';
import { BuildingIcon, ChartIcon, ClipboardIcon, RefreshIcon, UsersIcon, WrenchIcon } from './icons';

// Три группы для сайдбара (Layout.tsx) — не зависят от роли сами по себе,
// но т.к. venue-scoped и admin-scoped разделы никогда не видны одной и той
// же роли одновременно (MANAGER всегда имеет Venue, ADMIN/SUPER_ADMIN —
// никогда, см. getVisibleModules ниже), на практике MANAGER видит только
// группы venue+tools, а ADMIN/SUPER_ADMIN — только directory+tools. Порядок
// в этом массиве — порядок секций в сайдбаре, а не порядок puModules.
export const MODULE_GROUP_ORDER = ['venue', 'directory', 'tools'] as const;
export type PuModuleGroup = (typeof MODULE_GROUP_ORDER)[number];
export const MODULE_GROUP_LABELS: Record<PuModuleGroup, string> = {
  // Не «Моё заведение» — так называется первый же пункт внутри этой группы
  // (venue-profile), дословное совпадение текста заголовка секции и пункта
  // меню сбивало бы с толку визуально и ловилось тестами (findByText не
  // может понять, какое из двух совпадений имелось в виду).
  venue: 'Заведение',
  directory: 'Справочники',
  tools: 'Инструменты',
};

export interface PuModule {
  slug: string;
  // Относительный путь под /pu (basename задан в main.tsx), без ведущего слэша.
  path: string;
  title: string;
  minRole: Role;
  // Разделы «Управления заведением» физически требуют своего Venue (бэк
  // берёт его из req.manager.venueId). minRole: 'MANAGER' сам по себе не
  // годится как единственный гейт — ранговая проверка (ROLE_RANK) пускает
  // и ADMIN/SUPER_ADMIN, а у них venueId нет вообще (см. ARCHITECTURE.md —
  // они работают через служебную часть). Без этого флага такой раздел был
  // виден и кликабелен для ADMIN, но всегда падал на "Не удалось загрузить
  // заведение". apps/web решает то же самое точным сравнением роли
  // (TopBar.tsx: isManager = role === 'MANAGER') — здесь то же решение,
  // но через явное поле в реестре, а не разбросанные проверки по коду.
  requiresVenue?: boolean;
  group: PuModuleGroup;
  icon: ComponentType<{ className?: string }>;
  component: LazyExoticComponent<ComponentType>;
}

// Единый источник правды по разделам ПУ (см. PLAN по apps/pu) — из него
// строятся и сайдбар (Layout.tsx), и роуты (App.tsx), чтобы они не могли
// разъехаться (в отличие от старых AdminLayout/VenueLayout в apps/web, где
// вкладки и роуты объявлены отдельно друг от друга). Новый раздел ПУ —
// одна запись здесь, а не правки в двух местах.
export const puModules: PuModule[] = [
  {
    slug: 'venue-profile',
    path: 'profile',
    title: 'Моё заведение',
    minRole: 'MANAGER',
    requiresVenue: true,
    group: 'venue',
    icon: BuildingIcon,
    component: lazy(() => import('./pages/VenueProfilePage')),
  },
  {
    slug: 'venue-users',
    path: 'venue-users',
    title: 'Сотрудники заведения',
    minRole: 'MANAGER',
    requiresVenue: true,
    group: 'venue',
    icon: UsersIcon,
    component: lazy(() => import('./pages/VenueUsersPage')),
  },
  {
    slug: 'venues',
    path: 'venues',
    title: 'Заведения',
    minRole: 'ADMIN',
    group: 'directory',
    icon: BuildingIcon,
    component: lazy(() => import('./pages/VenuesPage')),
  },
  {
    slug: 'installation-works',
    path: 'installation-works',
    title: 'Монтажные работы',
    minRole: 'ADMIN',
    group: 'directory',
    icon: WrenchIcon,
    component: lazy(() => import('./pages/InstallationWorksPage')),
  },
  {
    slug: 'users',
    path: 'users',
    title: 'Пользователи',
    minRole: 'ADMIN',
    group: 'directory',
    icon: UsersIcon,
    component: lazy(() => import('./pages/UsersPage')),
  },
  {
    slug: 'analytics',
    path: 'analytics',
    title: 'Аналитика',
    minRole: 'MANAGER',
    requiresVenue: true,
    group: 'tools',
    icon: ChartIcon,
    component: lazy(() => import('./pages/AnalyticsPage')),
  },
  {
    slug: 'analytics-admin',
    path: 'analytics-admin',
    // Тот же заголовок «Аналитика», что и у venue-scoped раздела выше — не
    // разъедется в сайдбаре: getVisibleModules гейтит по minRole/requiresVenue,
    // ADMIN/SUPER_ADMIN и MANAGER никогда не видят оба варианта одновременно.
    // В конце списка (не перед venues/users) — не меняет текущую страницу по
    // умолчанию для ADMIN (IndexRedirect берёт первый видимый раздел).
    title: 'Аналитика',
    minRole: 'ADMIN',
    group: 'tools',
    icon: ChartIcon,
    component: lazy(() => import('./pages/AdminAnalyticsPage')),
  },
  {
    slug: 'audit-log',
    path: 'audit-log',
    title: 'Логи',
    minRole: 'MANAGER',
    requiresVenue: true,
    group: 'tools',
    icon: ClipboardIcon,
    component: lazy(() => import('./pages/AuditLogPage')),
  },
  {
    slug: 'audit-log-admin',
    path: 'audit-log-admin',
    // Тот же приём, что у «Аналитики» выше — venue-scoped и общий вариант
    // никогда не видны одной и той же роли одновременно, конец списка не
    // меняет текущую страницу по умолчанию.
    title: 'Логи',
    minRole: 'ADMIN',
    group: 'tools',
    icon: ClipboardIcon,
    component: lazy(() => import('./pages/AdminAuditLogPage')),
  },
  {
    slug: 'sync',
    path: 'sync',
    title: 'Синхронизация',
    // Только SUPER_ADMIN — как раньше в старой ПУ (apps/web/admin), где весь
    // /admin сужен до SUPER_ADMIN. Бэкенд (/admin/sync-products) пускает и
    // ADMIN — это чисто UI-гейт, не новая граница безопасности.
    minRole: 'SUPER_ADMIN',
    group: 'tools',
    icon: RefreshIcon,
    component: lazy(() => import('./pages/SyncPage')),
  },
];

// Общая логика видимости раздела для текущего manager — используется и
// сайдбаром (Layout.tsx), и индексным редиректом с "/" (App.tsx), чтобы они
// не могли разойтись: раньше "/" вела на puModules[0] безусловно, из-за чего
// ADMIN (у которого нет Venue) при заходе в /pu попадал на venue-scoped
// раздел и RequireRole тут же выкидывал его обратно из бандла целиком.
export function getVisibleModules(manager: Manager | null): PuModule[] {
  const rank = manager ? ROLE_RANK[manager.role] : -1;
  return puModules.filter((m) => rank >= ROLE_RANK[m.minRole] && (!m.requiresVenue || manager?.venue != null));
}

// Сайдбар (Layout.tsx) рисует секции с заголовками, а не сплошной список —
// группирует уже отфильтрованные под роль модули по MODULE_GROUP_ORDER;
// пустые группы (нет ни одного видимого модуля) не возвращаются вовсе, а не
// рендерятся заголовком без пунктов.
export function getGroupedVisibleModules(manager: Manager | null): { group: PuModuleGroup; label: string; items: PuModule[] }[] {
  const visible = getVisibleModules(manager);
  return MODULE_GROUP_ORDER.map((group) => ({
    group,
    label: MODULE_GROUP_LABELS[group],
    items: visible.filter((m) => m.group === group),
  })).filter((g) => g.items.length > 0);
}
