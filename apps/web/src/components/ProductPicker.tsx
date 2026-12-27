import { useMemo, useState } from 'react';
import type { Product } from '@zenair/shared';
import { useAuth } from '../auth/AuthContext';
import { AREA_LABELS } from '../lib/constructor';
import { formatProductPrice, isPreorder } from '../lib/preorder';
import { SEARCH_LIMIT, filterProducts, sortByName } from '../lib/productSearch';
import { loadRecentProductIds, rememberProductId } from '../lib/recentProducts';

interface ProductPickerProps {
  products: Product[];
  onAdd: (product: Product) => void;
  onClose: () => void;
  // Режим КП: моделей в документе может быть несколько, поэтому лист не
  // закрывается после добавления — иначе каждая следующая позиция стоила бы
  // менеджеру повторного прохода по всему выбору. «Акция» берёт ровно один
  // товар (см. PromoPanel), там выбор сразу закрывает лист.
  multiple?: boolean;
  // Уход в «Конструктор» (подбор по морозу/тишине/бюджету/функциям, чего в
  // листе нет): раньше туда можно было попасть только через ≡ Меню, потеряв
  // контекст. Не передан — кнопки нет (в «Акции» подбор ни к чему).
  onOpenConstructor?: () => void;
}

type Tab = 'search' | 'brand';

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <line x1="16.5" y1="16.5" x2="21" y2="21" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="4 12 9 17 20 6" />
    </svg>
  );
}

function Chip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${
        on ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-white text-gray-700'
      }`}
    >
      {label}
    </button>
  );
}

function ModelRow({
  product,
  added,
  onPick,
}: {
  product: Product;
  added: boolean;
  onPick: (product: Product) => void;
}) {
  const preorder = isPreorder(product);
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(product)}
        aria-label={`Добавить: ${product.name}`}
        className={`flex w-full items-center gap-3 rounded-lg border p-2.5 text-left ${
          preorder ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-white'
        }`}
      >
        {product.imageUrl ? (
          <img src={product.imageUrl} alt="" className="shrink-0 rounded object-contain" style={{ height: 52, width: 52 }} />
        ) : (
          <div className="flex shrink-0 items-center justify-center rounded bg-panel text-[10px] text-gray-600" style={{ height: 52, width: 52 }}>
            нет фото
          </div>
        )}

        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium leading-snug text-gray-800">{product.name}</p>
          <p className="mt-0.5 text-xs text-gray-500">
            {product.brand}
            {product.attributes.area ? ` · ${product.attributes.area}` : ''}
          </p>
          <p className="mt-1 flex items-center gap-2">
            <span className="text-sm font-semibold text-gray-900">{formatProductPrice(product)}</span>
            {preorder && (
              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-700">Предзаказ</span>
            )}
          </p>
        </div>

        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white ${
            added ? 'bg-green-600' : 'bg-brand'
          }`}
        >
          {added ? <CheckIcon /> : <PlusIcon />}
        </span>
      </button>
    </li>
  );
}

export function ProductPicker({
  products,
  onAdd,
  onClose,
  multiple = false,
  onOpenConstructor,
}: ProductPickerProps) {
  const { manager } = useAuth();
  const managerId = manager?.id ?? null;

  const [tab, setTab] = useState<Tab>('search');
  const [query, setQuery] = useState('');
  const [areaClass, setAreaClass] = useState<number | null>(null);
  const [addedIds, setAddedIds] = useState<number[]>([]);
  const [brand, setBrand] = useState<string | null>(null);
  const [series, setSeries] = useState<string | null>(null);

  // Список «недавних» фиксируем на время открытия листа: если пересчитывать
  // его после каждого добавления, строки прыгали бы под пальцем.
  const [recentIds] = useState(() => (managerId ? loadRecentProductIds(managerId) : []));

  const handlePick = (product: Product) => {
    onAdd(product);
    if (managerId) rememberProductId(managerId, product.id);
    if (!multiple) {
      onClose();
      return;
    }
    setAddedIds((prev) => (prev.includes(product.id) ? prev : [...prev, product.id]));
  };

  const isBrowsing = query.trim() === '' && areaClass === null;

  const recentProducts = useMemo(
    () => recentIds.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => p !== undefined),
    [recentIds, products],
  );

  const found = useMemo(() => sortByName(filterProducts(products, query, areaClass)), [products, query, areaClass]);

  // Пока менеджер ничего не искал — «Недавние» сверху, а под ними весь
  // каталог: подсказка не должна прятать остальные модели.
  const sections = useMemo(() => {
    if (!isBrowsing) {
      return [{ key: 'found', title: 'Найдено', count: found.length, items: found.slice(0, SEARCH_LIMIT) }];
    }
    const rest = found.filter((p) => !recentProducts.some((r) => r.id === p.id));
    return [
      ...(recentProducts.length > 0
        ? [{ key: 'recent', title: 'Недавние', count: recentProducts.length, items: recentProducts }]
        : []),
      { key: 'all', title: 'Все модели', count: rest.length, items: rest.slice(0, SEARCH_LIMIT) },
    ];
  }, [isBrowsing, found, recentProducts]);

  const isEmpty = sections.every((section) => section.items.length === 0);

  const brands = useMemo(() => [...new Set(products.map((p) => p.brand))].sort(), [products]);
  // Логотип бренда уже приходит со синком для «Конструктора» — переиспользуем
  // его в плитках, чтобы бренд узнавался с одного взгляда.
  const brandLogos = useMemo(() => {
    const map = new Map<string, string>();
    for (const product of products) {
      const logo = product.attributes.brandLogoUrl;
      if (logo && !map.has(product.brand)) map.set(product.brand, logo);
    }
    return map;
  }, [products]);

  const brandProducts = useMemo(
    () => (brand ? sortByName(products.filter((p) => p.brand === brand)) : []),
    [products, brand],
  );
  const seriesList = useMemo(
    () => [...new Set(brandProducts.map((p) => p.series ?? ''))].filter(Boolean).sort(),
    [brandProducts],
  );
  const brandShown = series ? brandProducts.filter((p) => (p.series ?? '') === series) : brandProducts;

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/30">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Добавить кондиционер"
        className="flex h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white shadow-xl"
      >
        <div className="flex items-center justify-between gap-2 px-4 pt-4">
          <h2 className="text-lg font-semibold text-gray-800">Добавить кондиционер</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="-mr-2 flex h-11 w-11 items-center justify-center text-gray-500"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="mt-2 flex gap-1 rounded-lg bg-panel p-1 mx-4">
          <button
            type="button"
            aria-pressed={tab === 'search'}
            onClick={() => setTab('search')}
            className={`flex-1 rounded py-1.5 text-sm font-medium ${tab === 'search' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}
          >
            Поиск
          </button>
          <button
            type="button"
            aria-pressed={tab === 'brand'}
            onClick={() => setTab('brand')}
            className={`flex-1 rounded py-1.5 text-sm font-medium ${tab === 'brand' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}
          >
            По бренду
          </button>
        </div>

        {tab === 'search' ? (
          <>
            <div className="px-4 pt-3">
              <label htmlFor="picker-query" className="sr-only">
                Поиск по каталогу
              </label>
              <div className="relative flex items-center">
                <span className="pointer-events-none absolute left-3 text-gray-400">
                  <SearchIcon />
                </span>
                <input
                  id="picker-query"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Модель, бренд или артикул"
                  className="w-full rounded-lg border border-gray-200 bg-panel/60 py-2.5 pl-10 pr-3 text-base text-gray-900 focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div className="flex gap-1.5 overflow-x-auto px-4 py-2.5">
              <Chip label="Все" on={areaClass === null} onClick={() => setAreaClass(null)} />
              {AREA_LABELS.map((label, index) => (
                <Chip
                  key={label}
                  label={label}
                  on={areaClass === index}
                  onClick={() => setAreaClass(areaClass === index ? null : index)}
                />
              ))}
            </div>

            <div className="flex-1 overflow-y-auto px-4 pb-3">
              {isEmpty ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-medium text-gray-700">Ничего не найдено</p>
                  <p className="mt-2 text-xs text-gray-500">Проверьте написание или снимите фильтр по площади</p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setAreaClass(null);
                    }}
                    className="mt-4 rounded bg-brand px-4 py-2 text-sm font-medium text-white"
                  >
                    Сбросить
                  </button>
                  {onOpenConstructor && (
                    <button
                      type="button"
                      onClick={onOpenConstructor}
                      className="mt-3 block w-full text-sm font-medium text-brand"
                    >
                      Подобрать по условиям
                    </button>
                  )}
                </div>
              ) : (
                sections.map((section) => (
                  <div key={section.key} className="pb-1">
                    <div className="flex items-baseline justify-between py-1.5">
                      <p className="text-xs font-semibold text-gray-500">{section.title}</p>
                      <p className="text-xs text-gray-400">
                        {section.count > SEARCH_LIMIT
                          ? `${section.count} — показаны первые ${SEARCH_LIMIT}`
                          : section.count}
                      </p>
                    </div>
                    <ul className="space-y-2">
                      {section.items.map((product) => (
                        <ModelRow
                          key={product.id}
                          product={product}
                          added={addedIds.includes(product.id)}
                          onPick={handlePick}
                        />
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 overflow-y-auto px-4 pb-3 pt-3">
            {brand === null ? (
              <>
                <p className="pb-2 text-xs font-semibold text-gray-500">Бренд</p>
                <div className="grid grid-cols-3 gap-2">
                  {brands.map((b) => {
                    const logo = brandLogos.get(b);
                    return (
                      <button
                        key={b}
                        type="button"
                        onClick={() => {
                          setBrand(b);
                          setSeries(null);
                        }}
                        className="flex h-14 items-center justify-center rounded-lg border border-gray-200 px-2 text-center text-sm font-medium text-gray-700"
                      >
                        {logo ? <img src={logo} alt={b} className="max-h-6 max-w-full object-contain" /> : b}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 pb-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBrand(null);
                      setSeries(null);
                    }}
                    className="text-sm font-medium text-brand"
                  >
                    ← Все бренды
                  </button>
                  <span className="text-sm font-semibold text-gray-800">{brand}</span>
                </div>

                {seriesList.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pb-3">
                    <Chip label="Все серии" on={series === null} onClick={() => setSeries(null)} />
                    {seriesList.map((s) => (
                      <Chip key={s} label={s} on={series === s} onClick={() => setSeries(series === s ? null : s)} />
                    ))}
                  </div>
                )}

                <ul className="space-y-2">
                  {brandShown.map((product) => (
                    <ModelRow
                      key={product.id}
                      product={product}
                      added={addedIds.includes(product.id)}
                      onPick={handlePick}
                    />
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        <div className="space-y-2 border-t border-gray-200 p-4">
          {onOpenConstructor && (
            <button
              type="button"
              onClick={onOpenConstructor}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 12h4l3-7 4 14 3-7h4" />
              </svg>
              Не знаете модель? Подобрать по условиям
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`h-12 w-full rounded-lg text-sm font-semibold ${
              multiple && addedIds.length > 0 ? 'bg-brand text-white' : 'bg-panel text-gray-700'
            }`}
          >
            {multiple
              ? addedIds.length > 0
                ? `Готово · в КП ${addedIds.length}`
                : 'Готово'
              : 'Отмена'}
          </button>
        </div>
      </div>
    </div>
  );
}
