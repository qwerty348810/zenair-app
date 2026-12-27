import { useEffect, useRef, useState } from 'react';
import type { Product } from '@zenair/shared';
import type { UseConstructorReturn } from '../hooks/useConstructor';
import {
  BUDGET_STEPS,
  METRIC_DEFS,
  NOISE_STEPS,
  ROOMS,
  budgetKey,
  budgetLabel,
  featureLabel,
  isDeadChoice,
  parseAreaClass,
  roomLabel,
  specLine,
  type Budget,
  type MetricRange,
  type ScoredModel,
  type ProductKind,
} from '../lib/constructor';
import { formatProductPrice, isPreorder } from '../lib/preorder';

interface ConstructorPanelProps {
  constructor: UseConstructorReturn;
  isLoading: boolean;
  onAddToQuote: (product: Product) => void;
}

// Как на сайте: сразу видно 6 «остальных», «Показать больше» открывает до 50.
const REST_LIMIT = 6;
const REST_MAX = 50;
const TOAST_MS = 4500;
const CATEGORY_LABELS: Record<ProductKind, string> = {
  conditioner: 'Кондиционеры',
  heatPump: 'Тепловые насосы',
  indoor: 'Внутренние блоки',
  outdoor: 'Наружные блоки',
};
const CATEGORY_ORDER: ProductKind[] = ['conditioner', 'heatPump', 'indoor', 'outdoor'];

function plural(n: number, one: string, few: string, many: string): string {
  const a = n % 10;
  const b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 10 || b >= 20)) return few;
  return many;
}

function FeatureIcon({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="26"
      height="26"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

// Кнопка-чип значения параметра. «Серая» (dead) — выбор привёл бы к нулю
// моделей: остаётся кликабельной, но вместо выбора показывает подсказку.
function Chip({
  label,
  on,
  dead,
  onClick,
}: {
  label: string;
  on: boolean;
  dead: boolean;
  onClick: () => void;
}) {
  const style = on
    ? 'border-brand bg-brand text-white'
    : dead
      ? 'border-gray-200 bg-gray-100 text-gray-400'
      : 'border-gray-300 bg-white text-gray-700 hover:border-brand';
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-disabled={dead || undefined}
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-sm ${style}`}
    >
      {label}
    </button>
  );
}

function Section({ title, value, children }: { title: string; value?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-800">{title}</h3>
        {value && <span className="text-xs text-gray-500">{value}</span>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  );
}

function FilterDisclosure({ id, title, value, open, onToggle, children }: {
  id: string; title: string; value: string; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return <section className="space-y-2">
    <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle}
      className="flex w-full items-center justify-between gap-2 rounded border border-gray-300 bg-white px-3 py-2 text-left text-sm font-medium text-gray-800">
      <span>{title} <span className="font-normal text-gray-500">· {value}</span></span>
      <span aria-hidden="true">{open ? '−' : '+'}</span>
    </button>
    {open && <div id={id} className="flex flex-wrap gap-2">{children}</div>}
  </section>;
}

function MetricRangeField({ label, range, onApply }: { label: string; range: MetricRange; onApply: (range: MetricRange) => void }) {
  const [minDraft, setMinDraft] = useState(range.min?.toString() ?? '');
  const [maxDraft, setMaxDraft] = useState(range.max?.toString() ?? '');
  const [error, setError] = useState(false);
  useEffect(() => {
    setMinDraft(range.min?.toString() ?? '');
    setMaxDraft(range.max?.toString() ?? '');
    setError(false);
  }, [range.min, range.max]);

  const parse = (value: string): number | null | undefined => {
    if (!value.trim()) return null;
    const number = Number(value.trim().replace(',', '.'));
    return Number.isFinite(number) && number >= 0 ? number : undefined;
  };
  const apply = () => {
    const min = parse(minDraft);
    const max = parse(maxDraft);
    if (min === undefined || max === undefined || (min !== null && max !== null && min > max)) {
      setError(true);
      return;
    }
    setError(false);
    if (min !== range.min || max !== range.max) onApply({ min, max });
  };

  return <div className="space-y-1.5">
    <p className="text-sm font-semibold text-gray-800">{label}</p>
    <div className="grid grid-cols-2 gap-2">
      <label className="text-xs text-gray-600">От
        <input type="text" inputMode="decimal" aria-label={`${label} от`} aria-invalid={error || undefined} value={minDraft}
          onChange={(event) => setMinDraft(event.target.value)} onBlur={apply}
          onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
          className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 text-sm text-gray-900" />
      </label>
      <label className="text-xs text-gray-600">До
        <input type="text" inputMode="decimal" aria-label={`${label} до`} aria-invalid={error || undefined} value={maxDraft}
          onChange={(event) => setMaxDraft(event.target.value)} onBlur={apply}
          onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
          className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 text-sm text-gray-900" />
      </label>
    </div>
    {error && <p className="text-xs text-red-700">Введите числа от 0; значение «От» не должно быть больше «До».</p>}
  </div>;
}

// Как на сайте: логотип производителя вместо названия бренда над моделью.
// Ставит синк (attributes.brandLogoUrl, из image корневого термина бренда в
// WooCommerce) — есть не у всех брендов, тогда просто текст названия.
function BrandLabel({ product }: { product: Product }) {
  const logoUrl = product.attributes.brandLogoUrl;
  if (logoUrl) {
    return <img src={logoUrl} alt={product.brand} className="h-4 max-w-[96px] object-contain object-left" />;
  }
  return <p className="text-xs uppercase tracking-wide text-gray-500">{product.brand}</p>;
}

function AddToQuoteButton({ product, onAdd }: { product: Product; onAdd: (product: Product) => void }) {
  return (
    <button
      type="button"
      aria-label={`Добавить в КП: ${product.name}`}
      onClick={() => onAdd(product)}
      className="shrink-0 rounded bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-600"
    >
      В КП
    </button>
  );
}

function ProductLink({ product }: { product: Product }) {
  const directUrl = product.attributes.productUrl?.startsWith('https://') ? product.attributes.productUrl : null;
  const url = directUrl ?? (product.wcId
    ? `https://zenair.by/?post_type=product&p=${product.wcId}`
    : `https://zenair.by/?s=${encodeURIComponent(product.sku || product.name)}&post_type=product`);
  return <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-brand underline">
    {directUrl || product.wcId ? 'На сайте ↗' : 'Найти на сайте ↗'}
  </a>;
}

function ModelCard({
  scored,
  badge,
  selectedFeatures,
  onAdd,
}: {
  scored: ScoredModel;
  badge: { label: string; tone: 'match' | 'margin' };
  selectedFeatures: string[];
  onAdd: (product: Product) => void;
}) {
  const { model, got } = scored;
  const { product } = model;
  const preorder = isPreorder(product);
  const extras = model.features
    .filter((k) => !selectedFeatures.includes(k))
    .slice(0, 3)
    .map(featureLabel);

  return (
    <li className={`rounded-lg border p-3 ${preorder ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-white'}`}>
      <p className={`mb-2 text-xs font-medium ${badge.tone === 'margin' ? 'text-amber-700' : 'text-emerald-700'}`}>{badge.label}</p>
      <div className="flex gap-3">
        {product.imageUrl ? (
          <img src={product.imageUrl} alt={product.name} className="h-20 w-20 flex-shrink-0 rounded object-contain" />
        ) : (
          <div className="flex h-20 w-20 flex-shrink-0 items-center justify-center rounded bg-panel text-[10px] text-gray-600">
            нет фото
          </div>
        )}
        <div className="min-w-0 flex-1">
          <BrandLabel product={product} />
          <p className="text-sm font-medium text-gray-900">{product.name}</p>
          <p className="text-xs text-gray-500">{specLine(model)}</p>
        </div>
      </div>

      {got.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-gray-700">
          {got.map((g) => (
            <li key={g}>
              <span className="mr-1 text-emerald-600" aria-hidden="true">
                ✓
              </span>
              {g}
            </li>
          ))}
        </ul>
      )}
      {extras.length > 0 && <p className="mt-1 text-xs text-gray-500">Ещё есть: {extras.join(', ')}</p>}

      <div className="mt-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-900">{formatProductPrice(product)}</p>
          {preorder && <p className="text-xs font-medium text-red-700">Предзаказ</p>}
          <ProductLink product={product} />
        </div>
        <AddToQuoteButton product={product} onAdd={onAdd} />
      </div>
    </li>
  );
}

function RestRow({ scored, total, onAdd }: { scored: ScoredModel; total: number; onAdd: (product: Product) => void }) {
  const { model, got, miss } = scored;
  const { product } = model;
  const preorder = isPreorder(product);
  const percent = total ? Math.round((got.length / total) * 100) : 100;

  return (
    <li className={`rounded-lg border p-3 ${preorder ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-white'}`}>
      <BrandLabel product={product} />
      <p className="text-sm font-medium text-gray-900">{product.name}</p>
      <p className="text-xs text-gray-500">{specLine(model)}</p>

      <div className="mt-2 flex items-center gap-2 text-xs text-gray-600">
        <span>
          Совпало {got.length} из {total}
        </span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200">
          <div className="h-full bg-brand" style={{ width: `${percent}%` }} />
        </div>
      </div>
      {miss.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {miss.map((m) => (
            <span key={m} className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
              {m}
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-900">{formatProductPrice(product)}</p>
          {preorder && <p className="text-xs font-medium text-red-700">Предзаказ</p>}
          <ProductLink product={product} />
        </div>
        <AddToQuoteButton product={product} onAdd={onAdd} />
      </div>
    </li>
  );
}

function UnclassifiedPumps({ products, showAll, onShowMore, onAdd }: {
  products: Product[];
  showAll: boolean;
  onShowMore: () => void;
  onAdd: (product: Product) => void;
}) {
  if (!products.length) return null;
  return <section className="space-y-2 border-t border-gray-200 pt-3">
    <h3 className="text-sm font-semibold text-gray-900">Тепловые насосы без указанной площади: {products.length}</h3>
    <p className="text-xs text-gray-500">Их нельзя сопоставить с выбранной площадью. Проверьте характеристики на сайте.</p>
    <ul className="space-y-2">
      {products.slice(0, showAll ? products.length : REST_LIMIT).map((product) => <li key={product.id} className="rounded-lg border border-gray-200 bg-white p-3">
        <BrandLabel product={product} />
        <p className="text-sm font-medium text-gray-900">{product.name}</p>
        <div className="mt-2 flex items-center justify-between gap-3">
          <div><p className="text-sm font-semibold text-gray-900">{formatProductPrice(product)}</p><ProductLink product={product} /></div>
          <AddToQuoteButton product={product} onAdd={onAdd} />
        </div>
      </li>)}
    </ul>
    {!showAll && products.length > REST_LIMIT && <button type="button" onClick={onShowMore}
      className="w-full rounded border border-gray-300 py-2 text-sm text-gray-700">Показать все {products.length}</button>}
  </section>;
}

export function ConstructorPanel({ constructor: c, isLoading, onAddToQuote }: ConstructorPanelProps) {
  const { conditions, catalog, models, evaluation: ev } = c;
  const unclassifiedPumps = c.category === 'heatPump'
    ? c.componentProducts.filter((product) => parseAreaClass(product.attributes.area) === null)
    : [];
  const [toast, setToast] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [additionalOpen, setAdditionalOpen] = useState(false);
  const [noiseOpen, setNoiseOpen] = useState(false);
  const [frostOpen, setFrostOpen] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [visibleMatches, setVisibleMatches] = useState(3);
  useEffect(() => {
    setFiltersOpen(false); setFeaturesOpen(false); setAdditionalOpen(false);
    setNoiseOpen(false); setFrostOpen(false); setBudgetOpen(false);
  }, [c.category]);
  useEffect(() => { setVisibleMatches(3); }, [c.category, c.brand, conditions, c.priceOrder]);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const showToast = (text: string) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  };
  const deadHint = (label: string) =>
    showToast(`При выборе «${label}» кондиционеры не будут найдены. Уберите один из параметров или выберите другое.`);

  const categoryTabs = (
    <div className="grid grid-cols-2 gap-2" aria-label="Категория оборудования">
      {CATEGORY_ORDER.map((kind) => (
        <button key={kind} type="button" aria-pressed={c.category === kind} onClick={() => c.setCategory(kind)}
          className={`rounded border px-2 py-2 text-sm ${c.category === kind ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-white text-gray-700'}`}>
          {CATEGORY_LABELS[kind]} ({c.categoryCounts[kind]})
        </button>
      ))}
    </div>
  );
  const brandBar = c.brands.length > 0 && (
    <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Бренды">
      <button type="button" aria-pressed={c.brand === null} onClick={() => c.setBrand(null)}
        className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${c.brand === null ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-white text-gray-700'}`}>
        Все бренды
      </button>
      {c.brands.map(({ name, logoUrl }) => (
        <button key={name} type="button" aria-label={name} aria-pressed={c.brand === name} onClick={() => c.setBrand(name)}
          className={`flex min-w-20 shrink-0 items-center justify-center rounded-full border px-3 py-1.5 text-sm ${c.brand === name ? 'border-brand bg-blue-50 text-brand' : 'border-gray-300 bg-white text-gray-700'}`}>
          {logoUrl ? <img src={logoUrl} alt="" className="h-5 max-w-20 object-contain" /> : name}
        </button>
      ))}
    </div>
  );

  if (isLoading) {
    return <p className="text-sm text-gray-500">Загружаем каталог…</p>;
  }
  if (c.category === 'indoor' || c.category === 'outdoor') {
    const budgetOptions: Budget[] = [...BUDGET_STEPS.map((max): Budget => ({ max })), { min: BUDGET_STEPS[BUDGET_STEPS.length - 1]! }];
    const shown = c.componentProducts.slice(0, c.showAll ? REST_MAX : REST_LIMIT);
    return (
      <div className="w-full max-w-md space-y-5">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Конструктор кондиционера</h2>
          <p className="text-xs text-gray-500">Отдельные блоки продаются без пары. Совместимость внутреннего и наружного блока нужно проверить перед добавлением в КП.</p>
        </div>
        {categoryTabs}
        <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}
          className="flex w-full items-center justify-between rounded border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800">
          <span>Фильтры{c.brand ? ` · ${c.brand}` : ''}</span><span aria-hidden="true">{filtersOpen ? 'Скрыть −' : 'Открыть +'}</span>
        </button>
        {filtersOpen && <Section title="Бюджет" value={conditions.budget ? budgetLabel(conditions.budget) : 'Не важно'}>
          <Chip label="Не важно" on={conditions.budget === null} dead={false} onClick={() => c.setBudget(null)} />
          {budgetOptions.map((budget) => <Chip key={budgetKey(budget)} label={budgetLabel(budget)}
            on={conditions.budget !== null && budgetKey(conditions.budget) === budgetKey(budget)} dead={false}
            onClick={() => c.setBudget(budget)} />)}
        </Section>}
        {filtersOpen && brandBar}
        <section className="space-y-3">
          <h3 className="text-base font-semibold text-gray-900">{CATEGORY_LABELS[c.category]}: {c.componentProducts.length}</h3>
          {c.componentProducts.length === 0 && <p className="text-sm text-gray-500">Нет товаров с выбранными условиями.</p>}
          <ul className="space-y-2">
            {shown.map((product) => <li key={product.id} className="rounded-lg border border-gray-200 bg-white p-3">
              <div className="flex items-center gap-3">
                {product.imageUrl && <img src={product.imageUrl} alt="" className="h-16 w-16 shrink-0 rounded object-contain" />}
                <div className="min-w-0 flex-1">
                  <BrandLabel product={product} />
                  <p className="text-sm font-medium text-gray-900">{product.name}</p>
                  <p className="text-sm font-semibold text-gray-900">{formatProductPrice(product)}</p>
                  <ProductLink product={product} />
                </div>
                <AddToQuoteButton product={product} onAdd={onAddToQuote} />
              </div>
            </li>)}
          </ul>
          {!c.showAll && c.componentProducts.length > REST_LIMIT && <button type="button" onClick={c.showMore}
            className="w-full rounded border border-gray-300 py-2 text-sm text-gray-700">Показать больше</button>}
          {c.showAll && c.componentProducts.length > REST_MAX && <p className="text-xs text-gray-500">Показаны первые {REST_MAX} товаров.</p>}
        </section>
      </div>
    );
  }
  if (models.length === 0) {
    return <div className="w-full max-w-md space-y-5">
      {categoryTabs}
      <Section title="Площадь комнаты" value={roomLabel(conditions.area)}>
        {ROOMS.map((room) => <Chip key={room} label={roomLabel(room)} on={conditions.area === room} dead={false}
          onClick={() => conditions.area !== room && c.setArea(room)} />)}
      </Section>
      <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}
        className="w-full rounded border border-gray-300 bg-white px-3 py-2 text-left text-sm font-medium text-gray-800">Фильтры</button>
      {filtersOpen && brandBar}
      <p className="text-sm text-gray-500">{c.category === 'heatPump' ? 'Нет насосов с указанной площадью для подбора.' : 'В этой категории нет моделей для подбора.'}</p>
      <UnclassifiedPumps products={unclassifiedPumps} showAll={c.showAll} onShowMore={c.showMore} onAdd={onAddToQuote} />
    </div>;
  }

  // Выбор значения параметра: «серое» даёт только подсказку, уже выбранное
  // повторным нажатием не снимается (для этого — «Не важно»).
  const choose = (label: string, dead: boolean, on: boolean, apply: () => void) => {
    if (dead) deadHint(label);
    else if (!on) apply();
  };

  const fullN = ev.full.length;
  const partialMatches = ev.rest.filter((s) => s.miss.length > 0);
  const restShown = Math.min(partialMatches.length, REST_MAX);
  const restVisible = partialMatches.slice(0, c.showAll ? REST_MAX : REST_LIMIT);

  let headline: string;
  let subline: string;
  if (!ev.fits.length) {
    headline = `Для ${roomLabel(conditions.area)} моделей в каталоге пока нет`;
    subline = 'Попробуйте соседнюю площадь.';
  } else if (!ev.total) {
    headline = `Модели для комнаты ${roomLabel(conditions.area)}`;
    subline = 'Выберите параметры и функции — подборка сузится.';
  } else if (fullN) {
    headline = `Собрали ${fullN} ${plural(fullN, 'модель', 'модели', 'моделей')} с вашим набором`;
    subline = `Комната ${roomLabel(conditions.area)} · условий: ${ev.total}`;
  } else {
    headline = 'Весь набор сразу — ни в одной модели';
    subline = `Комната ${roomLabel(conditions.area)} · условий: ${ev.total}`;
  }

  const frostOptions = catalog.frostSteps;
  const budgetOptions: Budget[] = [
    ...BUDGET_STEPS.map((max): Budget => ({ max })),
    { min: BUDGET_STEPS[BUDGET_STEPS.length - 1]! },
  ];
  const { budget } = conditions;

  return (
    <div className="w-full max-w-md space-y-5">
      <div>
        <h2 className="text-base font-semibold text-gray-900">{c.category === 'heatPump' ? 'Конструктор теплового насоса' : 'Конструктор кондиционера'}</h2>
        <p className="text-xs text-gray-500">Отметьте, что важно клиенту, — покажем модели, где есть всё сразу.</p>
      </div>
      {categoryTabs}
      <Section title="Площадь комнаты" value={roomLabel(conditions.area)}>
        {ROOMS.map((room) => (
          <Chip key={room} label={roomLabel(room)} on={conditions.area === room} dead={false} onClick={() => conditions.area !== room && c.setArea(room)} />
        ))}
      </Section>
      <Section title="Wi-Fi и инвертор">
        {(['wifi', 'inverter'] as const).map((key) => {
          const on = conditions.features.includes(key);
          const dead = !on && isDeadChoice(models, conditions, { features: [...conditions.features, key] }, on);
          return <Chip key={key} label={featureLabel(key)} on={on} dead={dead}
            onClick={() => dead ? deadHint(featureLabel(key)) : c.toggleFeature(key)} />;
        })}
      </Section>

      <FilterDisclosure id="constructor-noise" title="Тишина" value={conditions.noise !== null ? `до ${conditions.noise} дБ` : 'Не важно'}
        open={noiseOpen} onToggle={() => setNoiseOpen((open) => !open)}>
        <Chip label="Не важно" on={conditions.noise === null} dead={false} onClick={() => conditions.noise !== null && c.setNoise(null)} />
        {NOISE_STEPS.map((n) => {
          const on = conditions.noise === n;
          const dead = !on && isDeadChoice(models, conditions, { noise: n }, on);
          return (
            <Chip key={n} label={`до ${n} дБ`} on={on} dead={dead} onClick={() => choose(`до ${n} дБ`, dead, on, () => c.setNoise(n))} />
          );
        })}
      </FilterDisclosure>

      {frostOptions.length > 0 && (
        <FilterDisclosure id="constructor-frost" title="Обогрев в мороз" value={conditions.frost !== null ? `до −${conditions.frost} °C` : 'Не важно'}
          open={frostOpen} onToggle={() => setFrostOpen((open) => !open)}>
          <Chip label="Не важно" on={conditions.frost === null} dead={false} onClick={() => conditions.frost !== null && c.setFrost(null)} />
          {frostOptions.map((t) => {
            const on = conditions.frost === t;
            const dead = !on && isDeadChoice(models, conditions, { frost: t }, on);
            return (
              <Chip key={t} label={`до −${t} °C`} on={on} dead={dead} onClick={() => choose(`до −${t} °C`, dead, on, () => c.setFrost(t))} />
            );
          })}
        </FilterDisclosure>
      )}

      <FilterDisclosure id="constructor-budget" title="Бюджет" value={budget ? budgetLabel(budget) : 'Не важно'}
        open={budgetOpen} onToggle={() => setBudgetOpen((open) => !open)}>
        <Chip label="Не важно" on={budget === null} dead={false} onClick={() => budget !== null && c.setBudget(null)} />
        {budgetOptions.map((b) => {
          const on = budget !== null && budgetKey(budget) === budgetKey(b);
          const dead = !on && isDeadChoice(models, conditions, { budget: b }, on);
          return <Chip key={budgetKey(b)} label={budgetLabel(b)} on={on} dead={dead} onClick={() => choose(budgetLabel(b), dead, on, () => c.setBudget(b))} />;
        })}
      </FilterDisclosure>

      <button type="button" aria-expanded={additionalOpen} onClick={() => setAdditionalOpen((open) => !open)}
        className="flex w-full items-center justify-between rounded border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800">
        Дополнительные фильтры <span aria-hidden="true">{additionalOpen ? 'Скрыть −' : 'Открыть +'}</span>
      </button>
      {additionalOpen && <div className="space-y-3">
        {METRIC_DEFS.map(({ key, label }) => {
          const range = conditions.metrics?.[key] ?? { min: null, max: null };
          return <MetricRangeField key={key} label={label} range={range} onApply={(next) => c.setMetricRange(key, next)} />;
        })}
      </div>}

      <button type="button" aria-expanded={featuresOpen} onClick={() => setFeaturesOpen((open) => !open)}
        className="flex w-full items-center justify-between rounded border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800">
        <span>Функции{conditions.features.filter((key) => key !== 'wifi' && key !== 'inverter').length ?
          ` · выбрано ${conditions.features.filter((key) => key !== 'wifi' && key !== 'inverter').length}` : ''}</span>
        <span aria-hidden="true">{featuresOpen ? 'Скрыть −' : 'Открыть +'}</span>
      </button>
      {featuresOpen && <div className="grid grid-cols-2 gap-2">
          {catalog.features.filter((f) => f.key !== 'wifi' && f.key !== 'inverter').map((f) => {
            const on = conditions.features.includes(f.key);
            const dead = !on && isDeadChoice(models, conditions, { features: [...conditions.features, f.key] }, on);
            const style = on
              ? 'border-brand bg-brand text-white'
              : dead
                ? 'border-gray-200 bg-gray-100 text-gray-400'
                : 'border-gray-300 bg-white text-gray-700 hover:border-brand';
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={on}
                aria-disabled={dead || undefined}
                onClick={() => (dead ? deadHint(f.label) : c.toggleFeature(f.key))}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm ${style}`}
              >
                <FeatureIcon path={f.icon} />
                <span className="leading-tight">{f.label}</span>
              </button>
            );
          })}
        </div>
      }
      {brandBar}

      {(c.undoLabel !== null || ev.total > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {c.undoLabel !== null && (
            <button
              type="button"
              onClick={c.undo}
              className="rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-panel"
            >
              Отменить: {c.undoLabel}
            </button>
          )}
        </div>
      )}

      <section className="space-y-3" aria-live="polite">
        <div>
          <h3 className="text-base font-semibold text-gray-900">{headline}</h3>
          <p className="text-xs text-gray-500">{subline}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Порядок по цене">
          <span className="text-sm text-gray-600">Сначала:</span>
          <button type="button" aria-pressed={c.priceOrder === 'expensive'} onClick={() => c.setPriceOrder('expensive')}
            className={`rounded-full border px-3 py-1.5 text-sm ${c.priceOrder === 'expensive' ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-white text-gray-700'}`}>Дорогие</button>
          <button type="button" aria-pressed={c.priceOrder === 'budget'} onClick={() => c.setPriceOrder('budget')}
            className={`rounded-full border px-3 py-1.5 text-sm ${c.priceOrder === 'budget' ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-white text-gray-700'}`}>Бюджетные</button>
        </div>

        {ev.fits.length > 0 && ev.total > 0 && fullN === 0 && (
          <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Полного совпадения нет. Ниже ближайшие модели — смягчите один из параметров, и подходящие появятся.
          </p>
        )}

        {ev.full.length > 0 && (
          <ul className="space-y-3">
            {ev.full.slice(0, visibleMatches).map((s) => (
              <ModelCard
                key={s.model.product.id}
                scored={s}
                badge={{ label: ev.total ? 'Полное совпадение' : 'Подходит по площади', tone: 'match' }}
                selectedFeatures={conditions.features}
                onAdd={onAddToQuote}
              />
            ))}
          </ul>
        )}
        {fullN > visibleMatches && (
          <div className="flex gap-2">
            <button type="button" onClick={() => setVisibleMatches((n) => Math.min(n + 3, fullN))}
              className="flex-1 rounded border border-brand bg-white py-2 text-sm font-medium text-brand hover:bg-blue-50">
              Смотреть ещё {Math.min(3, fullN - visibleMatches)}
            </button>
            <button type="button" onClick={() => setVisibleMatches(fullN)}
              className="flex-1 rounded border border-gray-300 bg-white py-2 text-sm font-medium text-gray-700 hover:bg-panel">
              Смотреть все {fullN}
            </button>
          </div>
        )}

        {partialMatches.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-gray-800">
              Ещё {restShown} {plural(restShown, 'модель', 'модели', 'моделей')} под вашу площадь
            </h4>
            <ul className="space-y-2">
              {restVisible.map((s) => (
                <RestRow key={s.model.product.id} scored={s} total={ev.total} onAdd={onAddToQuote} />
              ))}
            </ul>
            {!c.showAll && restShown > REST_LIMIT && (
              <button
                type="button"
                onClick={c.showMore}
                className="w-full rounded border border-gray-300 py-2 text-sm text-gray-700 hover:bg-panel"
              >
                Показать больше
              </button>
            )}
            {c.showAll && partialMatches.length > REST_MAX && (
              <p className="text-xs text-gray-500">
                Показаны {restVisible.length} ближайших. Задайте больше условий, чтобы сузить подборку.
              </p>
            )}
          </div>
        )}

        {ev.margin.length > 0 && (
          <div className="space-y-2 border-t border-gray-200 pt-3">
            <div>
              <h4 className="text-sm font-semibold text-gray-800">
                Ещё {ev.margin.length} {plural(ev.margin.length, 'модель', 'модели', 'моделей')} классом мощнее — с запасом
              </h4>
              <p className="text-xs text-gray-500">Рассчитаны на комнату побольше, подойдут и для этой — с запасом по мощности.</p>
            </div>
            <ul className="space-y-3">
              {ev.margin.map((s) => (
                <ModelCard
                  key={s.model.product.id}
                  scored={s}
                  badge={{ label: 'С запасом — мощнее, чем нужно', tone: 'margin' }}
                  selectedFeatures={conditions.features}
                  onAdd={onAddToQuote}
                />
              ))}
            </ul>
          </div>
        )}
        <UnclassifiedPumps products={unclassifiedPumps} showAll={c.showAll} onShowMore={c.showMore} onAdd={onAddToQuote} />
      </section>

      {toast && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-40 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-lg bg-gray-900 px-4 py-3 text-sm text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
