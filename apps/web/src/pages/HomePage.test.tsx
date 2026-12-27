import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../auth/AuthContext';
import { buildQuotePdfBlob, buildQuotePngBlob, buildPromoPdfBlob, shareOrDownloadBlob } from '../lib/quoteExport';
import HomePage from './HomePage';

// html-to-image/@react-pdf/renderer используют canvas/шрифты, которых нет в
// jsdom — мокаем модуль-обёртку целиком, как и fetch ниже.
vi.mock('../lib/quoteExport', () => ({
  buildQuotePngBlob: vi.fn().mockResolvedValue(new Blob(['png'])),
  buildQuotePdfBlob: vi.fn().mockResolvedValue(new Blob(['pdf'])),
  buildPromoPdfBlob: vi.fn().mockResolvedValue(new Blob(['pdf'])),
  shareOrDownloadBlob: vi.fn().mockResolvedValue(undefined),
  buildQuoteFilename: (name: string, ext: string) => `КП_${name}_2026-08-01.${ext}`,
  buildPromoFilename: (name: string, ext: string) => `Акция_${name}_2026-08-01.${ext}`,
}));

// Показывает текущий query адресной строки — читать через getByTestId в
// тестах на синхронизацию подбора конструктора с URL (см. HomePage.tsx).
function LocationSearchProbe() {
  const location = useLocation();
  return <span data-testid="location-search">{location.search}</span>;
}

function renderHomePage(initialEntries: string[] = ['/']) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <AuthProvider>
          <HomePage />
        </AuthProvider>
        <LocationSearchProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;

describe('<HomePage>', () => {
  beforeEach(() => {
    // Тихий refresh при монтировании AuthProvider — в тесте cookie нет, всегда 401.
    // Без сессии useProducts выключен (enabled: accessToken != null), поэтому
    // «Добавить кондиционер» в этих тестах остаётся не при делах.
    fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: 'нет сессии' }, 401));
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(buildQuotePngBlob).mockClear();
    vi.mocked(buildQuotePdfBlob).mockClear();
    vi.mocked(shareOrDownloadBlob).mockClear();
    localStorage.clear();
  });

  it('открывает и закрывает панель «Монтаж»', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(screen.getByRole('button', { name: 'Монтаж' }));
    expect(screen.getByRole('dialog', { name: 'Монтаж' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('dialog', { name: 'Монтаж' })).not.toBeInTheDocument();
  });

  it('открывает панель «Заказчик»', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    expect(screen.getByRole('dialog', { name: 'Заказчик' })).toBeInTheDocument();
  });

  it('без имени/телефона заказчика «Печать» просит заполнить данные, а не открывает формат', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(screen.getByRole('button', { name: 'Печать' }));
    expect(screen.getByText('Заполните данные заказчика')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'PNG' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Заполнить' }));
    expect(screen.getByRole('dialog', { name: 'Заказчик' })).toBeInTheDocument();
  });

  it('запрашивает подтверждение выхода и отменяет без логаута', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(screen.getByRole('button', { name: 'Выход' }));
    expect(screen.getByText('Выйти из аккаунта?')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByText('Выйти из аккаунта?')).not.toBeInTheDocument();
    // Единственный вызов fetch — тихий refresh при монтировании, logout не вызывался.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('подтверждение выхода вызывает logout', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(screen.getByRole('button', { name: 'Выход' }));
    await user.click(screen.getByRole('button', { name: 'Выйти' }));

    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/auth/logout'), expect.anything());
  });

  it('без сессии не показывает ссылки на ПУ/заведение', async () => {
    const user = userEvent.setup();
    renderHomePage();
    await user.click(await screen.findByRole('button', { name: 'Меню' }));
    await screen.findByRole('link', { name: 'История' });
    expect(screen.queryByRole('link', { name: 'Панель управления (новая)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Панель управления (старая)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Моё заведение' })).not.toBeInTheDocument();
  });

  it('роль ADMIN — ссылка на новую ПУ, без старой и без «Моё заведение»', async () => {
    fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ accessToken: 'token', manager: { id: 1, email: 'admin', name: null, role: 'ADMIN', venue: null } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderHomePage();

    await user.click(await screen.findByRole('button', { name: 'Меню' }));
    expect(await screen.findByRole('link', { name: 'Панель управления (новая)' })).toHaveAttribute('href', '/pu');
    expect(screen.queryByRole('link', { name: 'Панель управления (старая)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Моё заведение' })).not.toBeInTheDocument();
  });

  it('роль SUPER_ADMIN — ссылки и на новую, и на старую ПУ', async () => {
    fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ accessToken: 'token', manager: { id: 3, email: 'super', name: null, role: 'SUPER_ADMIN', venue: null } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderHomePage();

    await user.click(await screen.findByRole('button', { name: 'Меню' }));
    expect(await screen.findByRole('link', { name: 'Панель управления (новая)' })).toHaveAttribute('href', '/pu');
    expect(screen.getByRole('link', { name: 'Панель управления (старая)' })).toHaveAttribute('href', '/admin');
  });

  it('роль MANAGER — ссылка «Моё заведение», без старой ПУ', async () => {
    fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ accessToken: 'token', manager: { id: 2, email: 'manager', name: null, role: 'MANAGER', venue: null } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderHomePage();

    await user.click(await screen.findByRole('button', { name: 'Меню' }));
    expect(await screen.findByRole('link', { name: 'Моё заведение' })).toHaveAttribute('href', '/venue');
    expect(screen.queryByRole('link', { name: 'Панель управления (старая)' })).not.toBeInTheDocument();
  });
});

const sampleProducts = [
  {
    id: 1,
    wcId: 9001,
    sku: 'A1',
    name: 'Gree Amber Prestige GWH09YE',
    brand: 'Gree',
    series: 'Amber Prestige',
    price: 1350,
    imageUrl: null,
    attributes: {},
    active: true,
  },
  {
    id: 2,
    wcId: 9006,
    sku: 'B1',
    name: 'TCL X-Fresh TAC-09CHSD',
    brand: 'TCL',
    series: 'X-Fresh',
    price: 1080,
    imageUrl: null,
    attributes: {},
    active: true,
  },
];

const sampleWorks = [
  { id: 1, code: 'install_base', title: 'Монтаж оборудования', defaultPrice: 450, isBase: true, sortOrder: 0 },
  { id: 2, code: 'wall_chase', title: 'Штробление стен', defaultPrice: 80, isBase: false, sortOrder: 1 },
];

type TestUser = ReturnType<typeof userEvent.setup>;

// Выбор модели (см. ProductPicker.tsx): список с поиском вместо трёх
// зависимых списков. В КП моделей может быть несколько, поэтому лист держится
// открытым, пока менеджер не нажмёт «Готово».
async function addModel(user: TestUser, name: string) {
  await user.click(await screen.findByRole('button', { name: 'Добавить кондиционер' }));
  await user.click(await screen.findByRole('button', { name: `Добавить: ${name}` }));
  await user.click(screen.getByRole('button', { name: /^Готово/ }));
}

// «Акция» берёт ровно один товар — там лист закрывается сразу после выбора.
async function pickPromoProduct(user: TestUser, name: string) {
  await user.click(await screen.findByRole('button', { name: 'Выбрать товар' }));
  await user.click(await screen.findByRole('button', { name: `Добавить: ${name}` }));
}

// В закреплённой полосе итога всегда видно только «Итого» — разбивка
// (оборудование/монтаж/предоплата) раскрывается по клику, см. TotalsBar.
async function openTotals(user: TestUser) {
  await user.click(await screen.findByRole('button', { name: /^Итого/ }));
}

describe('<HomePage> — выбор кондиционера', () => {
  beforeEach(() => {
    // Здесь сессия есть с самого начала — нужны реальные данные каталога для каскада.
    fetchMock = vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({ accessToken: 'token', manager: { id: 7, email: 'admin', name: null, role: 'MANAGER', venue: null } }),
        );
      }
      if (url.includes('/products')) {
        return Promise.resolve(jsonResponse(sampleProducts));
      }
      if (url.includes('/installation-works')) {
        return Promise.resolve(jsonResponse(sampleWorks));
      }
      if (url.includes('/quotes')) {
        return Promise.resolve(jsonResponse({ id: 1, clientId: 1, total: 1800, createdAt: '2026-08-01T00:00:00.000Z', publicToken: 'a1b2c3d4e5f60718293a4b5c6d7e8f90' }, 201));
      }
      if (url.includes('/promos')) {
        return Promise.resolve(jsonResponse({ id: 1, clientId: 1, createdAt: '2026-08-12T00:00:00.000Z' }, 201));
      }
      return Promise.resolve(jsonResponse({ error: 'нет обработчика' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(buildQuotePngBlob).mockClear();
    vi.mocked(buildQuotePdfBlob).mockClear();
    vi.mocked(buildPromoPdfBlob).mockClear();
    vi.mocked(shareOrDownloadBlob).mockClear();
  });

  it('находит модель по части названия и добавляет её в КП', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(await screen.findByRole('button', { name: 'Добавить кондиционер' }));
    await user.type(screen.getByLabelText('Поиск по каталогу'), 'gwh09');

    expect(screen.queryByRole('button', { name: 'Добавить: TCL X-Fresh TAC-09CHSD' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Добавить: Gree Amber Prestige GWH09YE' }));
    await user.click(screen.getByRole('button', { name: /^Готово/ }));

    expect(await screen.findByText('Gree Amber Prestige GWH09YE')).toBeInTheDocument();
  });

  it('добавляет две модели за одно открытие листа — он не закрывается после первой', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(await screen.findByRole('button', { name: 'Добавить кондиционер' }));
    await user.click(await screen.findByRole('button', { name: 'Добавить: Gree Amber Prestige GWH09YE' }));
    await user.click(screen.getByRole('button', { name: 'Добавить: TCL X-Fresh TAC-09CHSD' }));
    await user.click(screen.getByRole('button', { name: 'Готово · в КП 2' }));

    expect(await screen.findByText('Gree Amber Prestige GWH09YE')).toBeInTheDocument();
    expect(screen.getByText('TCL X-Fresh TAC-09CHSD')).toBeInTheDocument();
  });

  it('в следующий раз добавленная модель предлагается в «Недавних»', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'TCL X-Fresh TAC-09CHSD');

    await user.click(screen.getByRole('button', { name: 'Добавить кондиционер' }));

    const recent = (await screen.findByText('Недавние')).closest('div')!.parentElement!;
    expect(within(recent).getByRole('button', { name: 'Добавить: TCL X-Fresh TAC-09CHSD' })).toBeInTheDocument();
    expect(
      within(recent).queryByRole('button', { name: 'Добавить: Gree Amber Prestige GWH09YE' }),
    ).not.toBeInTheDocument();
  });

  it('меняет количество и удаляет позицию', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'TCL X-Fresh TAC-09CHSD');

    await screen.findByText('TCL X-Fresh TAC-09CHSD');
    await user.click(screen.getByText('+'));
    expect(screen.getByText('2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Удалить' }));
    expect(screen.queryByText('TCL X-Fresh TAC-09CHSD')).not.toBeInTheDocument();
  });

  it('удаление позиции ✕ убирает кондиционер из списка (в отличие от «Сброса»)', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');

    await screen.findByText('Gree Amber Prestige GWH09YE');
    await user.click(screen.getByRole('button', { name: 'Удалить' }));

    expect(screen.queryByText('Gree Amber Prestige GWH09YE')).not.toBeInTheDocument();
  });

  it('считает итого: оборудование + базовый монтаж по кол-ву кондиционеров', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');

    await screen.findByText('Gree Amber Prestige GWH09YE');
    await openTotals(user);
    expect(screen.getByTestId('totals-equipment')).toHaveTextContent('1350 BYN');
    expect(screen.getByTestId('totals-installation')).toHaveTextContent('450 BYN'); // база, 1 шт. × 450
    expect(screen.getByTestId('totals-total')).toHaveTextContent('1800 BYN');
  });

  it('учитывает выбранную работу и скидку в итоге', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.click(screen.getByRole('button', { name: 'Монтаж' }));
    await user.click(await screen.findByRole('button', { name: 'Увеличить количество: Штробление стен' }));
    await openTotals(user);

    // Монтаж: базовый 450 + Штробление стен 80 = 530; итого без скидки: 1350 + 530 = 1880
    expect(await screen.findByTestId('totals-installation')).toHaveTextContent('530 BYN');
    expect(screen.getByTestId('totals-total')).toHaveTextContent('1880 BYN');

    // Скидка — в правой панели «Заказчик» (перенесена из «Монтаж» в Этапе 5).
    await user.click(screen.getByRole('button', { name: 'Закрыть' }));
    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    const discountInput = await screen.findByLabelText('Скидка на оборудование, %');
    await user.clear(discountInput);
    await user.type(discountInput, '10');

    // Оборудование со скидкой: floor(1350 * 0.9) = 1215; итого 1215 + 530 = 1745
    expect(await screen.findByTestId('totals-equipment')).toHaveTextContent('1215 BYN');
    expect(screen.getByTestId('totals-total')).toHaveTextContent('1745 BYN');
  });

  it('выбор баннера показывает его заголовок в самом КП', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    expect(screen.queryByText('Скидка сезона на монтаж кондиционеров')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    await user.click(await screen.findByRole('button', { name: 'Скидка сезона' }));

    expect(await screen.findByText('Скидка сезона на монтаж кондиционеров')).toBeInTheDocument();
  });

  it('свой баннер заведения — показывается только когда загружен, выбор ведёт превью-картинку', async () => {
    fetchMock = vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({
            accessToken: 'token',
            manager: {
              id: 7,
              email: 'admin',
              name: null,
              role: 'MANAGER',
              venue: { id: 10, name: 'ZenAir', logoUrl: null, bannerUrl: '/uploads/venue-banner.png', phone: '+375291112233', address: null },
            },
          }),
        );
      }
      if (url.includes('/products')) return Promise.resolve(jsonResponse(sampleProducts));
      if (url.includes('/installation-works')) return Promise.resolve(jsonResponse(sampleWorks));
      // Баннер/лого показываются по живому GET /venue (см. hooks/useVenue.ts),
      // а не по снимку manager.venue из /auth/refresh — иначе не увидели бы
      // свежую картинку без повторного входа.
      if (url.includes('/venue')) {
        return Promise.resolve(
          jsonResponse({ id: 10, name: 'ZenAir', logoUrl: null, bannerUrl: '/uploads/venue-banner.png', phone: '+375291112233', address: null }),
        );
      }
      return Promise.resolve(jsonResponse({ error: 'нет обработчика' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    await user.click(await screen.findByRole('button', { name: 'Свой баннер заведения' }));

    const preview = await screen.findByAltText('Баннер заведения');
    expect(preview).toHaveAttribute('src', '/uploads/venue-banner.png');
  });

  it('«Сброс» сохраняет кондиционеры и монтаж, но чистит данные заказчика', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.click(screen.getByRole('button', { name: 'Монтаж' }));
    await user.click(await screen.findByRole('button', { name: 'Увеличить количество: Штробление стен' }));
    await user.click(screen.getByRole('button', { name: 'Закрыть' }));

    // «Сброс» теперь в шапке самой панели «Заказчик» (см. SidePanel headerExtra
    // в HomePage.tsx), а не в нижнем баре — поэтому кликаем его, не закрывая
    // панель.
    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    const discountInput = await screen.findByLabelText('Скидка на оборудование, %');
    await user.clear(discountInput);
    await user.type(discountInput, '10');
    await user.click(screen.getByRole('button', { name: 'Скидка сезона' }));

    await user.click(screen.getByRole('button', { name: 'Сброс' }));

    // Данные заказчика — очищены сразу же, панель остаётся открытой.
    expect(discountInput).toHaveValue(0);
    expect(screen.getByRole('button', { name: 'Без баннера' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Закрыть' }));

    // Оборудование и монтаж — сохранились.
    expect(screen.getByText('Gree Amber Prestige GWH09YE')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Монтаж' }));
    const installationDialog = await screen.findByRole('dialog', { name: 'Монтаж' });
    expect(within(installationDialog).getByText('Штробление стен')).toBeInTheDocument();
    expect(within(installationDialog).getByRole('spinbutton', { name: 'Цена: Штробление стен' })).toHaveValue(80);
    expect(within(installationDialog).getByText('1')).toBeInTheDocument(); // qty штробления не сброшена
    await user.click(screen.getByRole('button', { name: 'Закрыть' }));
  });

  it('из выбора модели можно уйти в «Конструктор»', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(await screen.findByRole('button', { name: 'Добавить кондиционер' }));
    await user.click(screen.getByRole('button', { name: /Подобрать по условиям/ }));

    const header = screen.getByRole('button', { name: 'Меню' }).closest('header')!;
    expect(within(header).getByText('Конструктор')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Добавить кондиционер' })).not.toBeInTheDocument();
  });

  it('панель «Заказчик» разделена на данные заказчика и условия сделки', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(await screen.findByRole('button', { name: 'Заказчик' }));

    expect(await screen.findByText('Данные заказчика')).toBeInTheDocument();
    expect(screen.getByText('Условия сделки')).toBeInTheDocument();
    expect(screen.getByLabelText('Скидка на оборудование, %')).toBeInTheDocument();
  });

  it('в полосе итога всегда видно «Итого», разбивка раскрывается по клику', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    expect(screen.getByTestId('totals-total')).toHaveTextContent('1800 BYN');
    expect(screen.queryByTestId('totals-equipment')).not.toBeInTheDocument();

    await openTotals(user);
    expect(screen.getByTestId('totals-equipment')).toBeInTheDocument();

    await openTotals(user);
    expect(screen.queryByTestId('totals-equipment')).not.toBeInTheDocument();
  });

  it('до выбора модели полосы итога нет', async () => {
    renderHomePage();

    expect(await screen.findByRole('button', { name: 'Добавить кондиционер' })).toBeInTheDocument();
    expect(screen.queryByTestId('totals-total')).not.toBeInTheDocument();
  });

  it('перед выбором формата показывает сам документ КП', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    await user.type(await screen.findByLabelText('Имя заказчика'), 'Иван Иванов');
    await user.type(screen.getByLabelText('Телефон'), '+375291234567');
    await user.click(screen.getByRole('button', { name: 'Закрыть' }));

    await user.click(screen.getByRole('button', { name: 'Печать' }));

    const dialog = screen.getByRole('dialog', { name: 'Печать' });
    expect(within(dialog).getByText('Коммерческое предложение')).toBeInTheDocument();
    expect(within(dialog).getByText('Иван Иванов')).toBeInTheDocument();
  });

  it('после заполнения имени/телефона «Печать» открывает выбор формата и сохраняет КП', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    await user.type(await screen.findByLabelText('Имя заказчика'), 'Иван Иванов');
    await user.type(screen.getByLabelText('Телефон'), '+375291234567');
    await user.click(screen.getByRole('button', { name: 'Закрыть' }));

    await user.click(screen.getByRole('button', { name: 'Печать' }));
    expect(screen.queryByText('Заполните данные заказчика')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PNG' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'PNG' }));

    await vi.waitFor(() => {
      const quoteCall = fetchMock.mock.calls.find((call: unknown[]) => (call[0] as string).includes('/quotes'));
      expect(quoteCall).toBeDefined();
    });
    const quoteCall = fetchMock.mock.calls.find((call: unknown[]) => (call[0] as string).includes('/quotes'));
    const quoteOptions = quoteCall![1] as { body: string };
    const body = JSON.parse(quoteOptions.body);
    expect(body.client).toEqual({ name: 'Иван Иванов', phone: '+375291234567' });
    expect(body.items).toEqual([
      { productId: 1, name: 'Gree Amber Prestige GWH09YE', price: 1350, qty: 1, imageUrl: null, attributes: {} },
    ]);
    expect(body.total).toBe(1800);

    // Файл построен, но модалка не закрылась и ничего не отправлено — ждём
    // отдельного тапа по «Отправить» (см. HomePage.handleConfirmShare: так
    // navigator.share() не теряет user activation после сохранения по сети).
    expect(await screen.findByRole('button', { name: 'Отправить' })).toBeInTheDocument();
    expect(buildQuotePngBlob).toHaveBeenCalledWith(expect.any(HTMLElement));
    expect(buildQuotePdfBlob).not.toHaveBeenCalled();
    expect(shareOrDownloadBlob).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(screen.queryByRole('dialog', { name: 'Печать' })).not.toBeInTheDocument();
    expect(shareOrDownloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'КП_Иван Иванов_2026-08-01.png', 'image/png');
  });

  it('заметка о клиенте уходит в POST /quotes, но не в печатный документ', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    await user.type(await screen.findByLabelText('Имя заказчика'), 'Иван Иванов');
    await user.type(screen.getByLabelText('Телефон'), '+375291234567');
    await user.type(screen.getByLabelText('Заметка (необязательно, только для сотрудников)'), 'Просил перезвонить после 18:00');
    await user.click(screen.getByRole('button', { name: 'Закрыть' }));

    await user.click(screen.getByRole('button', { name: 'Печать' }));
    await user.click(screen.getByRole('button', { name: 'PNG' }));

    await vi.waitFor(() => {
      const quoteCall = fetchMock.mock.calls.find((call: unknown[]) => (call[0] as string).includes('/quotes'));
      expect(quoteCall).toBeDefined();
    });
    const quoteCall = fetchMock.mock.calls.find((call: unknown[]) => (call[0] as string).includes('/quotes'));
    const body = JSON.parse((quoteCall![1] as { body: string }).body);
    expect(body.client).toEqual({ name: 'Иван Иванов', phone: '+375291234567', notes: 'Просил перезвонить после 18:00' });
  });

  it('выбор PDF строит PDF, а не PNG', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    await user.type(await screen.findByLabelText('Имя заказчика'), 'Пётр Петров');
    await user.type(screen.getByLabelText('Телефон'), '+375291112233');
    await user.click(screen.getByRole('button', { name: 'Закрыть' }));

    await user.click(screen.getByRole('button', { name: 'Печать' }));
    await user.click(screen.getByRole('button', { name: 'PDF' }));

    expect(await screen.findByRole('button', { name: 'Отправить' })).toBeInTheDocument();
    expect(buildQuotePdfBlob).toHaveBeenCalledWith(
      expect.objectContaining({ client: expect.objectContaining({ name: 'Пётр Петров' }) }),
    );
    expect(buildQuotePngBlob).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Отправить' }));
    expect(shareOrDownloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'КП_Пётр Петров_2026-08-01.pdf', 'application/pdf');
  });

  it('черновик КП автосохраняется и восстанавливается при следующей загрузке страницы', async () => {
    const user = userEvent.setup();
    const { unmount } = renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    await user.type(await screen.findByLabelText('Имя заказчика'), 'Черновик Тестов');
    await user.click(screen.getByRole('button', { name: 'Закрыть' }));

    // Автосохранение — с debounce (см. lib/quoteDraft.ts), ждём реальным
    // временем, а не fake timers — тут же рядом работает userEvent.
    await vi.waitFor(() => expect(localStorage.getItem('zenair-quote-draft:7')).not.toBeNull(), { timeout: 1000 });

    unmount();
    renderHomePage();

    expect(await screen.findByText('Gree Amber Prestige GWH09YE')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Заказчик' }));
    expect(await screen.findByDisplayValue('Черновик Тестов')).toBeInTheDocument();
  });

  it('черновик очищается после успешного сохранения КП', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    await user.type(await screen.findByLabelText('Имя заказчика'), 'Иван Иванов');
    await user.type(screen.getByLabelText('Телефон'), '+375291234567');
    await user.click(screen.getByRole('button', { name: 'Закрыть' }));

    await vi.waitFor(() => expect(localStorage.getItem('zenair-quote-draft:7')).not.toBeNull(), { timeout: 1000 });

    await user.click(screen.getByRole('button', { name: 'Печать' }));
    await user.click(screen.getByRole('button', { name: 'PNG' }));
    await screen.findByRole('button', { name: 'Отправить' });

    expect(localStorage.getItem('zenair-quote-draft:7')).toBeNull();
  });

  it('сбой сохранения КП не даёт скачать файл молча — модалка остаётся с ошибкой', async () => {
    fetchMock = vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({ accessToken: 'token', manager: { id: 7, email: 'admin', name: null, role: 'MANAGER', venue: null } }),
        );
      }
      if (url.includes('/products')) {
        return Promise.resolve(jsonResponse(sampleProducts));
      }
      if (url.includes('/installation-works')) {
        return Promise.resolve(jsonResponse(sampleWorks));
      }
      if (url.includes('/quotes')) {
        return Promise.resolve(jsonResponse({ error: 'Внутренняя ошибка сервера' }, 500));
      }
      return Promise.resolve(jsonResponse({ error: 'нет обработчика' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.click(screen.getByRole('button', { name: 'Заказчик' }));
    await user.type(await screen.findByLabelText('Имя заказчика'), 'Иван Иванов');
    await user.type(screen.getByLabelText('Телефон'), '+375291234567');
    await user.click(screen.getByRole('button', { name: 'Закрыть' }));

    await user.click(screen.getByRole('button', { name: 'Печать' }));
    await user.click(screen.getByRole('button', { name: 'PNG' }));

    // Модалка не закрылась, показана ошибка — раньше молча скачивался файл
    // и модалка закрывалась, будто КП сохранилось.
    expect(await screen.findByText(/Внутренняя ошибка сервера|Не удалось сохранить/)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Печать' })).toBeInTheDocument();
    expect(buildQuotePngBlob).not.toHaveBeenCalled();
    expect(shareOrDownloadBlob).not.toHaveBeenCalled();
  });
});

describe('<HomePage> — режим «Акция»', () => {
  beforeEach(() => {
    fetchMock = vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({ accessToken: 'token', manager: { id: 7, email: 'admin', name: null, role: 'MANAGER', venue: null } }),
        );
      }
      if (url.includes('/products')) {
        return Promise.resolve(jsonResponse(sampleProducts));
      }
      if (url.includes('/installation-works')) {
        return Promise.resolve(jsonResponse(sampleWorks));
      }
      if (url.includes('/promos')) {
        return Promise.resolve(jsonResponse({ id: 1, clientId: 1, createdAt: '2026-08-12T00:00:00.000Z' }, 201));
      }
      return Promise.resolve(jsonResponse({ error: 'нет обработчика' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(buildQuotePngBlob).mockClear();
    vi.mocked(buildPromoPdfBlob).mockClear();
    vi.mocked(shareOrDownloadBlob).mockClear();
  });

  it('тогл «Акция» переключает экран и прячет «Монтаж»/«Заказчик»', async () => {
    const user = userEvent.setup();
    renderHomePage();

    // «Акция» переехала в выпадающее «Меню» при редизайне TopBar — см. PROGRESS.md.
    await user.click(await screen.findByRole('button', { name: 'Меню' }));
    await user.click(screen.getByRole('button', { name: 'Перейти в Акцию' }));

    // Первый шаг режима «Акция» теперь — выбор одного из трёх готовых
    // шаблонов (см. PROGRESS.md, редизайн «Акции»), а не сразу форма.
    expect(await screen.findByRole('button', { name: '% скидка' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'N+M в подарок' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Фикс. цена' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Монтаж' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Заказчик' })).not.toBeInTheDocument();

    // Обратно в КП — пункт меню должен предлагать переключение на «КП», а
    // не молча продолжать писать «Акция» (баг, поймано по репорту Димы).
    await user.click(await screen.findByRole('button', { name: 'Меню' }));
    await user.click(screen.getByRole('button', { name: 'Перейти в КП' }));

    expect(await screen.findByRole('button', { name: 'Монтаж' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Заказчик' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '% скидка' })).not.toBeInTheDocument();
  });

  it('шаблон «% скидка»: выбирает товар, считает скидку и сохраняет акцию при печати', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(await screen.findByRole('button', { name: 'Меню' }));
    await user.click(screen.getByRole('button', { name: 'Перейти в Акцию' }));
    await user.click(await screen.findByRole('button', { name: '% скидка' }));
    await pickPromoProduct(user, 'Gree Amber Prestige GWH09YE');

    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.type(screen.getByLabelText('Название акции'), 'Летняя распродажа');
    const discountInput = screen.getByLabelText('Скидка, %');
    await user.clear(discountInput);
    await user.type(discountInput, '20');
    await user.type(screen.getByLabelText('Имя заказчика'), 'Иван Иванов');
    await user.type(screen.getByLabelText('Телефон заказчика'), '+375291234567');

    // 1350 × (1 − 20/100) = 1080, та же формула Math.floor, что и в Quote.
    expect(await screen.findByText('1080 BYN')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Печать' }));
    await user.click(screen.getByRole('button', { name: 'PNG' }));
    await screen.findByRole('button', { name: 'Отправить' });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/promos'),
      expect.objectContaining({ method: 'POST' }),
    );
    expect(buildQuotePngBlob).toHaveBeenCalled();
  });

  it('шаблон «N+M в подарок»: считает комплект и отправляет discountType BUNDLE', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(await screen.findByRole('button', { name: 'Меню' }));
    await user.click(screen.getByRole('button', { name: 'Перейти в Акцию' }));
    await user.click(await screen.findByRole('button', { name: 'N+M в подарок' }));
    await pickPromoProduct(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.type(screen.getByLabelText('Название акции'), '2+1 в подарок');
    await user.type(screen.getByLabelText('Имя заказчика'), 'Иван Иванов');
    await user.type(screen.getByLabelText('Телефон заказчика'), '+375291234567');

    // Дефолт «Платит» 2 / «Бесплатно» 1 (как на референсе 2+1): 1350 × 2 = 2700.
    expect(await screen.findByText('2700 BYN')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Печать' }));
    await user.click(screen.getByRole('button', { name: 'PNG' }));
    await screen.findByRole('button', { name: 'Отправить' });

    const promoCall = fetchMock.mock.calls.find(([url]) => typeof url === 'string' && url.includes('/promos'));
    expect(promoCall).toBeDefined();
    const body = JSON.parse(promoCall![1].body as string);
    expect(body).toMatchObject({ discountType: 'BUNDLE', bundlePayCount: 2, bundleFreeCount: 1, priceDiscounted: 2700 });
  });

  it('шаблон «Фикс. цена»: отправляет discountType FIXED_PRICE с введённой ценой', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(await screen.findByRole('button', { name: 'Меню' }));
    await user.click(screen.getByRole('button', { name: 'Перейти в Акцию' }));
    await user.click(await screen.findByRole('button', { name: 'Фикс. цена' }));
    await pickPromoProduct(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');

    await user.type(screen.getByLabelText('Название акции'), 'Спеццена');
    await user.type(screen.getByLabelText('Новая цена, BYN'), '999');
    await user.type(screen.getByLabelText('Имя заказчика'), 'Иван Иванов');
    await user.type(screen.getByLabelText('Телефон заказчика'), '+375291234567');

    expect(await screen.findByText('999 BYN')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Печать' }));
    await user.click(screen.getByRole('button', { name: 'PNG' }));
    await screen.findByRole('button', { name: 'Отправить' });

    const promoCall = fetchMock.mock.calls.find(([url]) => typeof url === 'string' && url.includes('/promos'));
    expect(promoCall).toBeDefined();
    const body = JSON.parse(promoCall![1].body as string);
    expect(body).toMatchObject({ discountType: 'FIXED_PRICE', priceDiscounted: 999 });
  });
});

describe('<HomePage> — правка цены кондиционера (ADMIN/SUPER_ADMIN)', () => {
  function stubFetch(role: string) {
    fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(jsonResponse({ accessToken: 'token', manager: { id: 7, email: 'x', name: null, role, venue: null } }));
      }
      if (url.includes('/admin/products/1') && init?.method === 'PATCH') {
        const { price } = JSON.parse(init.body as string);
        return Promise.resolve(jsonResponse({ ...sampleProducts[0], price }));
      }
      if (url.includes('/products')) return Promise.resolve(jsonResponse(sampleProducts));
      if (url.includes('/installation-works')) return Promise.resolve(jsonResponse(sampleWorks));
      return Promise.resolve(jsonResponse({ error: 'нет обработчика' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);
  }

  async function addFirstProduct(user: ReturnType<typeof userEvent.setup>) {
    await addModel(user, 'Gree Amber Prestige GWH09YE');
    await screen.findByText('Gree Amber Prestige GWH09YE');
  }

  it.each(['ADMIN', 'SUPER_ADMIN'])('%s: клик по названию открывает окно, новая цена уходит в итог', async (role) => {
    stubFetch(role);
    const user = userEvent.setup();
    renderHomePage();
    await addFirstProduct(user);

    await user.click(screen.getByRole('button', { name: 'Изменить цену: Gree Amber Prestige GWH09YE' }));
    const dialog = screen.getByRole('dialog', { name: 'Цена кондиционера' });
    const input = within(dialog).getByLabelText('Цена, BYN');
    expect(input).toHaveValue('1350');

    await user.clear(input);
    await user.type(input, '1200');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Цена кондиционера' })).not.toBeInTheDocument());
    await openTotals(user);
    expect(screen.getByTestId('totals-equipment')).toHaveTextContent('1200 BYN');
    expect(screen.getByTestId('totals-total')).toHaveTextContent('1650 BYN');

    const patchCall = fetchMock.mock.calls.find(([url, init]) => String(url).includes('/admin/products/1') && init?.method === 'PATCH');
    expect(JSON.parse(patchCall![1].body as string)).toEqual({ price: 1200 });
  });

  it('MANAGER: название не кликабельно, окна цены нет', async () => {
    stubFetch('MANAGER');
    const user = userEvent.setup();
    renderHomePage();
    await addFirstProduct(user);

    expect(screen.queryByRole('button', { name: /Изменить цену/ })).not.toBeInTheDocument();
  });

  it('отрицательная цена — ошибка в окне, запрос не уходит', async () => {
    stubFetch('ADMIN');
    const user = userEvent.setup();
    renderHomePage();
    await addFirstProduct(user);

    await user.click(screen.getByRole('button', { name: /Изменить цену/ }));
    const dialog = screen.getByRole('dialog', { name: 'Цена кондиционера' });
    const input = within(dialog).getByLabelText('Цена, BYN');
    await user.clear(input);
    await user.type(input, '-5');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Цена не может быть отрицательной');
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });
});

describe('<HomePage> — модели под предзаказ', () => {
  const preorderProduct = {
    id: 3,
    wcId: 9010,
    sku: 'P1',
    name: 'Gree Amber Prestige GWH24YE',
    brand: 'Gree',
    series: 'Amber Prestige',
    price: 0,
    imageUrl: null,
    attributes: { preorder: true },
    active: true,
  };

  beforeEach(() => {
    fetchMock = vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(jsonResponse({ accessToken: 'token', manager: { id: 7, email: 'x', name: null, role: 'MANAGER', venue: null } }));
      }
      if (url.includes('/products')) return Promise.resolve(jsonResponse([sampleProducts[0], preorderProduct]));
      if (url.includes('/installation-works')) return Promise.resolve(jsonResponse(sampleWorks));
      return Promise.resolve(jsonResponse({ error: 'нет обработчика' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  it('в выборе модели предзаказ подсвечен светло-красным и помечен текстом', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await user.click(await screen.findByRole('button', { name: 'Добавить кондиционер' }));

    const preorderRow = await screen.findByRole('button', { name: 'Добавить: Gree Amber Prestige GWH24YE' });
    expect(preorderRow).toHaveClass('bg-red-50');
    expect(within(preorderRow).getByText('Предзаказ')).toBeInTheDocument();
    expect(within(preorderRow).getByText('цена не указана')).toBeInTheDocument();

    const normalRow = screen.getByRole('button', { name: 'Добавить: Gree Amber Prestige GWH09YE' });
    expect(normalRow).not.toHaveClass('bg-red-50');
  });

  it('добавленный предзаказ в КП подсвечен и подписан', async () => {
    const user = userEvent.setup();
    renderHomePage();

    await addModel(user, 'Gree Amber Prestige GWH24YE');

    const row = (await screen.findByText('Gree Amber Prestige GWH24YE')).closest('li')!;
    expect(row).toHaveClass('bg-red-50');
    expect(within(row).getByText('Предзаказ')).toBeInTheDocument();
    expect(within(row).getByText('цена не указана')).toBeInTheDocument();
  });
});

describe('<HomePage> — вкладка «Конструктор»', () => {
  function model(id: number, name: string, price: number, attributes: Record<string, unknown>) {
    return {
      id,
      wcId: 9100 + id,
      sku: null,
      name,
      brand: 'Gree',
      series: 'Amber',
      price,
      imageUrl: null,
      attributes: { area: '25–35 м²', minTemp: '-20°C', noiseInner: '22', ...attributes },
      active: true,
    };
  }
  const catalog = [
    model(11, 'Модель Ион+WiFi', 1500, { wifi: true, features: ['ion'], brandLogoUrl: 'https://cdn.example/logo-gree.png', productUrl: 'https://zenair.by/product/model-11/' }),
    model(12, 'Модель только WiFi', 1200, { wifi: true }),
    model(13, 'Модель Предзаказ', 0, { wifi: true, features: ['ion'], preorder: true }),
    model(14, 'Модель УФ', 1800, { features: ['uv'], brandLogoUrl: 'https://cdn.example/logo-gree.png' }),
    model(15, 'Большая комната', 3000, { area: '70+ м²', features: ['ion'] }),
    model(16, 'Мощнее с запасом', 1600, { area: '35–50 м²', features: ['ion'] }),
  ];

  beforeEach(() => {
    fetchMock = vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(jsonResponse({ accessToken: 'token', manager: { id: 7, email: 'x', name: null, role: 'MANAGER', venue: null } }));
      }
      if (url.includes('/products')) return Promise.resolve(jsonResponse(catalog));
      if (url.includes('/installation-works')) return Promise.resolve(jsonResponse(sampleWorks));
      return Promise.resolve(jsonResponse({ error: 'нет обработчика' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
  });

  async function openConstructor(user: ReturnType<typeof userEvent.setup>, openFilters = true) {
    await user.click(await screen.findByRole('button', { name: 'Меню' }));
    await user.click(screen.getByRole('button', { name: 'Перейти в Конструктор' }));
    await screen.findByRole('heading', { name: 'Конструктор кондиционера' });
    if (openFilters) {
      await user.click(screen.getByRole('button', { name: /^Функции/ }));
    }
  }

  it('показывает отдельные блоки и тепловые насосы в своих категориях, цену блока фильтрует', async () => {
    const specialCatalog = [
      ...catalog,
      model(17, 'Внутренний блок мульти-сплит LG', 1200, { area: '25–35 м²' }),
      model(18, 'Наружный блок мульти-сплит LG', 2600, { area: undefined }),
      model(19, 'Насос KingHome', 2200, { categories: ['Тепловые насосы'], features: ['ion'] }),
      { ...model(23, 'Насос без функций', 2500, { categories: ['Тепловые насосы'] }), brand: 'MDV' },
      model(24, 'Насос без площади', 2800, { categories: ['Тепловые насосы'], area: undefined }),
    ];
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) return Promise.resolve(jsonResponse({ accessToken: 'token', manager: { id: 7, email: 'x', name: null, role: 'MANAGER', venue: null } }));
      if (url.includes('/products')) return Promise.resolve(jsonResponse(specialCatalog));
      if (url.includes('/installation-works')) return Promise.resolve(jsonResponse(sampleWorks));
      return Promise.resolve(jsonResponse({ error: 'нет обработчика' }, 404));
    }));
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user);

    expect(screen.queryByText('Внутренний блок мульти-сплит LG')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Внутренние блоки (1)' }));
    expect(screen.getByText('Внутренний блок мульти-сплит LG')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Фильтры/ }));
    await user.click(screen.getByRole('button', { name: 'до 1000 BYN' }));
    expect(screen.queryByText('Внутренний блок мульти-сплит LG')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Не важно' }));
    await user.click(screen.getByRole('button', { name: 'Наружные блоки (1)' }));
    expect(screen.getByText('Наружный блок мульти-сплит LG')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Тепловые насосы (3)' }));
    expect(screen.getByText('Насос KingHome')).toBeInTheDocument();
    expect(screen.getByText('Насос без площади')).toBeInTheDocument();
    expect(screen.getByText('Площадь комнаты')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Бюджет ·/ })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Ионизатор' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Функции/ }));
    await user.click(screen.getByRole('button', { name: 'Ионизатор' }));
    expect(screen.getByText('Собрали 1 модель с вашим набором')).toBeInTheDocument();
    expect(screen.getByText('Насос без функций').closest('li')).toHaveTextContent('нет: Ионизатор');
    await user.click(screen.getByRole('button', { name: 'MDV' }));
    expect(screen.getByRole('button', { name: 'Ионизатор' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Ионизатор' }));
    expect(screen.getByText('Насос без функций')).toBeInTheDocument();
  });

  it('раскрывает условия отдельно, показывает бренды под функциями и отбирает модели по бренду', async () => {
    const extendedCatalog = [
      ...catalog,
      model(20, 'Модель 5', 1900, {}),
      model(21, 'Модель 6', 2000, {}),
      { ...model(22, 'Модель другого бренда', 2100, {}), brand: 'MDV' },
    ];
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) return Promise.resolve(jsonResponse({ accessToken: 'token', manager: { id: 7, email: 'x', name: null, role: 'MANAGER', venue: null } }));
      if (url.includes('/products')) return Promise.resolve(jsonResponse(extendedCatalog));
      if (url.includes('/installation-works')) return Promise.resolve(jsonResponse(sampleWorks));
      return Promise.resolve(jsonResponse({ error: 'нет обработчика' }, 404));
    }));
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user, false);

    expect(screen.queryByRole('button', { name: 'Ионизатор' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'MDV' })).toBeInTheDocument();
    expect(screen.getByText('Площадь комнаты')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Тишина/ })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: /^Обогрев в мороз/ })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: /^Бюджет ·/ })).toHaveAttribute('aria-expanded', 'false');
    await user.click(screen.getByRole('button', { name: /^Тишина/ }));
    expect(screen.getByRole('button', { name: /^Тишина/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /^Обогрев в мороз/ })).toHaveAttribute('aria-expanded', 'false');
    await user.click(screen.getByRole('button', { name: /^Бюджет ·/ }));
    expect(screen.getByRole('button', { name: /^Тишина/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /^Бюджет ·/ })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: /^Обогрев в мороз/ }));
    expect(screen.getByRole('button', { name: /^Обогрев в мороз/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /^Тишина/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Смотреть ещё 3' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Смотреть ещё 3' }));
    expect(screen.getByText('Модель 5')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Смотреть все 7' }));
    expect(screen.getByText('Модель другого бренда')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /^Функции/ }).compareDocumentPosition(screen.getByLabelText('Бренды')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'MDV' }));
    expect(screen.getByText('Модель другого бренда')).toBeInTheDocument();
    expect(screen.queryByText('Модель 5')).not.toBeInTheDocument();
    expect(screen.getByText('Площадь комнаты')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ионизатор' })).not.toBeInTheDocument();
  });

  it('сортирует найденные кондиционеры по цене в обе стороны', async () => {
    const priceCatalog = [
      model(41, 'Дорогая модель', 2600, {}),
      model(42, 'Средняя модель', 1800, {}),
      model(43, 'Бюджетная модель', 1200, {}),
    ];
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) return Promise.resolve(jsonResponse({ accessToken: 'token', manager: { id: 7, email: 'x', name: null, role: 'MANAGER', venue: null } }));
      if (url.includes('/products')) return Promise.resolve(jsonResponse(priceCatalog));
      if (url.includes('/installation-works')) return Promise.resolve(jsonResponse(sampleWorks));
      return Promise.resolve(jsonResponse({ error: 'нет обработчика' }, 404));
    }));
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user, false);

    const expensive = screen.getByText('Дорогая модель').closest('li')!;
    const budget = screen.getByText('Бюджетная модель').closest('li')!;
    expect(expensive.compareDocumentPosition(budget) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Дорогие' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Бюджетные' }));
    expect(screen.getByRole('button', { name: 'Бюджетные' })).toHaveAttribute('aria-pressed', 'true');
    const reorderedBudget = screen.getByText('Бюджетная модель').closest('li')!;
    const reorderedExpensive = screen.getByText('Дорогая модель').closest('li')!;
    expect(reorderedBudget.compareDocumentPosition(reorderedExpensive) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('дополнительные фильтры задают диапазон мощности, а карточка ведёт на сайт в новой вкладке', async () => {
    const powerCatalog = [
      model(31, 'Подходящая мощность', 1800, { powerKw: '3,50 (1,0~4,0)', productUrl: 'https://zenair.by/product/test-31/' }),
      model(32, 'Другая мощность', 1900, { powerKw: '5,20' }),
    ];
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.includes('/auth/refresh')) return Promise.resolve(jsonResponse({ accessToken: 'token', manager: { id: 7, email: 'x', name: null, role: 'MANAGER', venue: null } }));
      if (url.includes('/products')) return Promise.resolve(jsonResponse(powerCatalog));
      if (url.includes('/installation-works')) return Promise.resolve(jsonResponse(sampleWorks));
      return Promise.resolve(jsonResponse({ error: 'нет обработчика' }, 404));
    }));
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user, false);
    const link = screen.getByText('Подходящая мощность').closest('li')!.querySelector('a')!;
    expect(link).toHaveAttribute('href', 'https://zenair.by/product/test-31/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('Другая мощность').closest('li')!.querySelector('a')).toHaveAttribute('href', 'https://zenair.by/?post_type=product&p=9132');

    expect(screen.queryByLabelText('Мощность на охлаждение, кВт от')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Дополнительные фильтры/ }));
    expect(screen.getByLabelText('Мощность на обогрев, кВт от')).toBeInTheDocument();
    expect(screen.getByLabelText('Потребление на охлаждение, кВт до')).toBeInTheDocument();
    expect(screen.getByLabelText('Потребление на обогрев, кВт до')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Мощность на охлаждение, кВт от'), '3');
    await user.type(screen.getByLabelText('Мощность на охлаждение, кВт до'), '4');
    await user.tab();
    expect(screen.getByText('Собрали 1 модель с вашим набором')).toBeInTheDocument();
    expect(screen.getByText('Подходящая мощность')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location-search')).toHaveTextContent('powerCoolMin=3&powerCoolMax=4'));
  });

  it('вкладка открывается из меню, прячет «Монтаж»/«Заказчик»/«Печать», из неё можно вернуться в КП', async () => {
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user);

    expect(screen.queryByRole('button', { name: 'Монтаж' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Заказчик' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Печать' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Меню' }));
    expect(screen.getByRole('button', { name: 'Перейти в Акцию' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Перейти в Конструктор' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Перейти в КП' }));
    expect(await screen.findByRole('button', { name: 'Монтаж' })).toBeInTheDocument();
  });

  it('в шапке видно название текущего режима', async () => {
    const user = userEvent.setup();
    renderHomePage();

    const header = (await screen.findByRole('button', { name: 'Меню' })).closest('header')!;
    expect(within(header).getByText('КП')).toBeInTheDocument();

    await openConstructor(user);
    expect(within(header).getByText('Конструктор')).toBeInTheDocument();
    expect(within(header).queryByText('КП')).not.toBeInTheDocument();
  });

  it('по умолчанию — модели под 30 м²; функция сужает подбор, предзаказ красный и без цены', async () => {
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user);

    expect(screen.getByText('Модели для комнаты 30 м²')).toBeInTheDocument();
    expect(screen.queryByText('Большая комната')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ионизатор' }));

    expect(screen.getByText('Собрали 2 модели с вашим набором')).toBeInTheDocument();
    const preorderCard = screen.getByText('Модель Предзаказ').closest('li')!;
    expect(preorderCard).toHaveClass('bg-red-50');
    expect(within(preorderCard).getByText('Предзаказ')).toBeInTheDocument();
    expect(within(preorderCard).getByText('цена не указана')).toBeInTheDocument();
    // Не подходящая по функции модель — в «остальных» с пометкой.
    const rest = screen.getByText('Модель только WiFi').closest('li')!;
    expect(within(rest).getByText('нет: Ионизатор')).toBeInTheDocument();
  });

  it('«серая» функция: после выбора ионизатора УФ-обработка ведёт к нулю моделей — подсказка вместо выбора', async () => {
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user);

    await user.click(screen.getByRole('button', { name: 'Ионизатор' }));
    const uv = screen.getByRole('button', { name: 'УФ-обработка' });
    expect(uv).toHaveAttribute('aria-disabled', 'true');

    await user.click(uv);

    expect(screen.getByRole('status')).toHaveTextContent('кондиционеры не будут найдены');
    expect(uv).toHaveAttribute('aria-pressed', 'false');
  });

  it('логотип бренда (attributes.brandLogoUrl) — картинкой в карточке и в «остальных»; без логотипа — текстом', async () => {
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user);

    // Модель 11 (лого) и 13 (лого) — среди топ-3 карточек, 14 (без лого) — в «остальных».
    const withLogo = screen.getByText('Модель Ион+WiFi').closest('li')!;
    expect(within(withLogo).getByRole('img', { name: 'Gree' })).toHaveAttribute('src', 'https://cdn.example/logo-gree.png');
    const noLogo = screen.getByText('Модель только WiFi').closest('li')!;
    expect(within(noLogo).getByText('Gree')).toBeInTheDocument();
    expect(within(noLogo).queryByRole('img', { name: 'Gree' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Смотреть все 4' }));
    const moreWithLogo = screen.getByText('Модель УФ').closest('li')!;
    expect(within(moreWithLogo).getByRole('img', { name: 'Gree' })).toHaveAttribute('src', 'https://cdn.example/logo-gree.png');
  });

  it('модели соседнего класса площади (мощнее) — отдельным блоком «с запасом», а не в основном списке', async () => {
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user);

    await user.click(screen.getByRole('button', { name: 'Ионизатор' }));

    expect(screen.getByText('Ещё 1 модель классом мощнее — с запасом')).toBeInTheDocument();
    const marginCard = screen.getByText('Мощнее с запасом').closest('li')!;
    expect(within(marginCard).getByText('С запасом — мощнее, чем нужно')).toBeInTheDocument();
    // «Собрали 2 модели» — счёт только по своему классу, соседний в него не входит.
    expect(screen.getByText('Собрали 2 модели с вашим набором')).toBeInTheDocument();
  });

  it('«Отменить» возвращает предыдущее условие, «Сброс» снимает все условия', async () => {
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user);

    await user.click(screen.getByRole('button', { name: 'Ионизатор' }));
    expect(screen.getByRole('button', { name: 'Ионизатор' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Отменить: Ионизатор' }));
    expect(screen.getByRole('button', { name: 'Ионизатор' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: /Отменить:/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Wi-Fi' }));
    await user.click(screen.getByRole('button', { name: 'Сброс' }));
    expect(screen.getByRole('button', { name: 'Wi-Fi' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('смена площади показывает модели другого класса', async () => {
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user);

    await user.click(screen.getByRole('button', { name: '70+ м²' }));

    expect(screen.getByText('Модели для комнаты 70+ м²')).toBeInTheDocument();
    expect(screen.getByText('Большая комната')).toBeInTheDocument();
    expect(screen.queryByText('Модель Ион+WiFi')).not.toBeInTheDocument();
  });

  it('«В КП» добавляет модель в КП и возвращает на экран КП с итогом', async () => {
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user);

    await user.click(screen.getByRole('button', { name: 'Добавить в КП: Модель Ион+WiFi' }));

    expect(await screen.findByRole('button', { name: 'Монтаж' })).toBeInTheDocument();
    expect(screen.getByText('Модель Ион+WiFi')).toBeInTheDocument();
    await openTotals(user);
    expect(screen.getByTestId('totals-equipment')).toHaveTextContent('1500 BYN');
  });

  it('подбор не теряется при переходе в КП и обратно', async () => {
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user);
    await user.click(screen.getByRole('button', { name: 'Ионизатор' }));

    await user.click(screen.getByRole('button', { name: 'Меню' }));
    await user.click(screen.getByRole('button', { name: 'Перейти в КП' }));
    await user.click(await screen.findByRole('button', { name: 'Меню' }));
    await user.click(screen.getByRole('button', { name: 'Перейти в Конструктор' }));

    await user.click(screen.getByRole('button', { name: /^Функции/ }));
    expect(await screen.findByRole('button', { name: 'Ионизатор' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('ссылка ?area=80&f=ion сразу открывает «Конструктор» с этим набором (шаринг подбора)', async () => {
    renderHomePage(['/?area=80&f=ion']);

    await screen.findByRole('heading', { name: 'Конструктор кондиционера' });
    expect(screen.getByText('Собрали 1 модель с вашим набором')).toBeInTheDocument();
    expect(screen.getByText('Большая комната')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /^Функции/ }));
    expect(screen.getByRole('button', { name: 'Ионизатор' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('подбор синхронизируется с адресной строкой; уход из «Конструктора» её очищает', async () => {
    const user = userEvent.setup();
    renderHomePage();
    await openConstructor(user);
    expect(screen.getByTestId('location-search')).toHaveTextContent('?area=30');

    await user.click(screen.getByRole('button', { name: 'Ионизатор' }));
    await waitFor(() => expect(screen.getByTestId('location-search')).toHaveTextContent('?area=30&f=ion'));

    await user.click(screen.getByRole('button', { name: 'Меню' }));
    await user.click(screen.getByRole('button', { name: 'Перейти в КП' }));
    await waitFor(() => expect(screen.getByTestId('location-search')).toHaveTextContent(''));
  });
});
