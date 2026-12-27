import type { Product } from '@zenair/shared';

// Логика вкладки «Конструктор» — перенос подбора из js/ac-constructor.js
// сайта zenair.by (/constructor/): условия (площадь + мороз/тишина/бюджет +
// функции) → модели с полным совпадением и «остальные» с пометкой, чего не
// хватает. Здесь только чистые функции без React (см. ConstructorPanel.tsx).

export const CURRENCY = 'BYN';

// Комнаты, из которых выбирает менеджер; класс площади модели — по roomClass.
export const ROOMS = [15, 20, 25, 30, 35, 40, 50, 60, 80];
export const AREA_LABELS = ['до 25 м²', '25–35 м²', '35–50 м²', '50–70 м²', 'от 70 м²'];
// Ступени тишины и бюджета заданы вручную, из каталога не считаются.
export const NOISE_STEPS = [20, 24, 28];
export const BUDGET_STEPS = [1000, 1500, 2000, 2500, 3000, 3500, 4000];
// «Обогрев в мороз» показываем только от −15 °C (как на сайте).
const MIN_FROST_STEP = 15;

export function roomLabel(area: number): string {
  return area >= 80 ? '70+ м²' : `${area} м²`;
}

// Класс площади: 0 «до 25», 1 «25–35», 2 «35–50», 3 «50–70», 4 «от 70».
export function roomClass(area: number): number {
  if (area <= 25) return 0;
  if (area <= 35) return 1;
  if (area <= 50) return 2;
  if (area <= 70) return 3;
  return 4;
}

function firstNumber(text: string | undefined): number {
  const match = text?.match(/\d+(?:[.,]\d+)?/);
  return match ? Number(match[0].replace(',', '.')) : 0;
}

function numbers(text: string): number[] {
  return (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => Number(n.replace(',', '.')));
}

/**
 * Класс площади модели по строке из WooCommerce: «до 25 м²», «25–35 м²»,
 * «70+ м²» или точное число («70 м²»). Для диапазона и «до N» берётся верхняя
 * граница — модель рассчитана на комнату до N м². Сайтовый конструктор точные
 * числа отбрасывает (знает только 5 классов), здесь такие модели не теряются.
 */
export function parseAreaClass(area: string | undefined): number | null {
  if (!area) return null;
  const nums = numbers(area);
  if (nums.length === 0) return null;
  if (area.includes('+')) return 4;
  return roomClass(Math.max(...nums));
}

/** «−20°C» → 20; «Нет обогрева» и пустое → 0. */
export function parseFrost(minTemp: string | undefined): number {
  return Math.floor(firstNumber(minTemp));
}

/** «17» → 17, «25-43» → 25 (лучший, нижний), «57/54» → 57, пустое → 0. */
export function parseNoise(noise: string | undefined): number {
  return Math.floor(firstNumber(noise));
}

export const METRIC_DEFS = [
  { key: 'powerCool', label: 'Мощность на охлаждение, кВт', attribute: 'powerKw' },
  { key: 'powerHeat', label: 'Мощность на обогрев, кВт', attribute: 'powerKwHeat' },
  { key: 'consumptionCool', label: 'Потребление на охлаждение, кВт', attribute: 'consumptionCoolKw' },
  { key: 'consumptionHeat', label: 'Потребление на обогрев, кВт', attribute: 'consumptionHeatKw' },
] as const;
export type MetricKey = (typeof METRIC_DEFS)[number]['key'];
export type MetricRange = { min: number | null; max: number | null };

/** Из «2,50 (0,50 ~ 3,25)» берём номинальное значение 2,50 кВт. */
export function parseMetric(value: string | undefined): number | null {
  const n = firstNumber(value);
  return n > 0 && Number.isFinite(n) ? n : null;
}

export interface FeatureDef {
  key: string;
  label: string;
  // Контур иконки (SVG path в квадрате 24×24), как в сайтовом конструкторе.
  icon: string;
}

// Ключи плиток из семейств (ion…ifeel) совпадают с featureFamilies.json на
// бэке (apps/api/src/products/featureFamilies.json, проставляет синк);
// wifi/inverter берутся из флагов атрибутов.
export const FEATURE_DEFS: FeatureDef[] = [
  { key: 'wifi', label: 'Wi-Fi', icon: 'M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 19.5h.01' },
  { key: 'inverter', label: 'Инвертор', icon: 'M3 12c3-6 5-6 9 0s6 6 9 0' },
  { key: 'ion', label: 'Ионизатор', icon: 'M7 4v8M3 8h8M14 17h7M5 20l14-16' },
  {
    key: 'selfclean',
    label: 'Самоочистка',
    icon: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11ZM9.5 14.5a2.5 2.5 0 0 0 2.5 2.5',
  },
  {
    key: 'uv',
    label: 'УФ-обработка',
    icon: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5',
  },
  { key: 'filter', label: 'Фильтры очистки', icon: 'M3 5h18l-7 8v6l-4-2v-4L3 5Z' },
  { key: 'quiet', label: 'Тихий ночной режим', icon: 'M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5Z' },
  { key: 'turbo', label: 'Турборежим', icon: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z' },
  { key: 'timer', label: 'Таймер', icon: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z' },
  { key: 'dehum', label: 'Осушение', icon: 'M12 3s5 5.5 5 9.5a5 5 0 0 1-10 0C7 8.5 12 3 12 3ZM9 12h6' },
  { key: 'sensor', label: 'Датчик присутствия', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0' },
  { key: 'freshair', label: 'Приток свежего воздуха', icon: 'M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8' },
  { key: 'restart', label: 'Авторестарт', icon: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5' },
  { key: 'standby8', label: 'Дежурный обогрев +8 °C', icon: 'M4 20V10l8-6 8 6v10ZM10 20v-5h4v5' },
  { key: 'anticorr', label: 'Защита теплообменника', icon: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z' },
  { key: 'ifeel', label: 'Термодатчик в пульте', icon: 'M12 14V4a2 2 0 0 0-4 0v10a4 4 0 1 0 4 0ZM10 9v6' },
];

const FEATURE_LABELS = new Map(FEATURE_DEFS.map((f) => [f.key, f.label]));

export function featureLabel(key: string): string {
  return FEATURE_LABELS.get(key) ?? key;
}

export interface ConstructorModel {
  product: Product;
  areaClass: number;
  /** «Обогрев до −N °C» (0 — нет данных/нет обогрева). */
  frost: number;
  /** Уровень шума внутреннего блока, дБ (0 — нет данных). */
  noise: number;
  features: string[];
  price: number;
  metrics: Record<MetricKey, number | null>;
}

export type ProductKind = 'conditioner' | 'heatPump' | 'indoor' | 'outdoor';

/** Отдельные блоки не являются готовым кондиционером; тепловые насосы бывают сплит-системами. */
export function productKind(product: Product): ProductKind {
  const name = product.name.toLocaleLowerCase('ru');
  const type = (product.attributes.typeSystem ?? '').toLocaleLowerCase('ru');
  if (/внутренн(?:ий|его)\s+блок|indoor\s+(?:unit|block)/u.test(`${name} ${type}`)) return 'indoor';
  if (/(?:наружн(?:ый|ого)|внешн(?:ий|его))\s+блок|outdoor\s+(?:unit|block)/u.test(`${name} ${type}`)) return 'outdoor';
  const categories = product.attributes.categories ?? [];
  if (categories.some((category) => /теплов(?:ые|ой|ого)\s+насос/u.test(category.toLocaleLowerCase('ru'))) ||
      /теплов(?:ой|ого)\s+насос/u.test(`${name} ${type}`)) return 'heatPump';
  return 'conditioner';
}

export function productFeatureKeys(product: Product): string[] {
  const features = new Set(product.attributes.features ?? []);
  if (product.attributes.wifi) features.add('wifi');
  if (product.attributes.inverter) features.add('inverter');
  return [...features];
}

/**
 * Модели для подбора из каталога приложения. Без известного класса площади
 * модель не участвует (подбор всегда идёт от площади). Дубли (админ видит
 * каталоги всех заведений сразу) схлопываются по бренду и названию.
 */
export function buildModels(products: Product[]): ConstructorModel[] {
  const models: ConstructorModel[] = [];
  for (const product of products) {
    if (!product.active) continue;
    const areaClass = parseAreaClass(product.attributes.area);
    if (areaClass === null) continue;
    const features = productFeatureKeys(product);

    models.push({
      product,
      areaClass,
      frost: parseFrost(product.attributes.minTemp),
      noise: parseNoise(product.attributes.noiseInner),
      features,
      price: product.price,
      metrics: Object.fromEntries(METRIC_DEFS.map(({ key, attribute }) => [key, parseMetric(product.attributes[attribute])])) as Record<MetricKey, number | null>,
    });
  }
  return models;
}

export interface CatalogFeature extends FeatureDef {
  count: number;
}

export interface CatalogInfo {
  /** Плитки функций по популярности; без единой модели — скрыты. */
  features: CatalogFeature[];
  /** Реальные пороги «обогрев до −N °C» из каталога, по возрастанию. */
  frostSteps: number[];
}

export function buildCatalogInfo(models: ConstructorModel[]): CatalogInfo {
  const features = FEATURE_DEFS.map((def) => ({
    ...def,
    count: models.filter((m) => m.features.includes(def.key)).length,
  }))
    .filter((f) => f.count > 0)
    .sort((a, b) => b.count - a.count);
  const frostSteps = [...new Set(models.map((m) => m.frost))].filter((t) => t >= MIN_FROST_STEP).sort((a, b) => a - b);
  return { features, frostSteps };
}

// «до N» (max) или «свыше N» (min).
export type Budget = { max: number; min?: undefined } | { min: number; max?: undefined };

export function budgetKey(b: Budget): string {
  return b.max !== undefined ? `max-${b.max}` : `min-${b.min}`;
}

export function budgetLabel(b: Budget): string {
  return b.max !== undefined ? `до ${b.max} ${CURRENCY}` : `свыше ${b.min} ${CURRENCY}`;
}

export interface Conditions {
  area: number;
  frost: number | null;
  noise: number | null;
  budget: Budget | null;
  features: string[];
  metrics?: Partial<Record<MetricKey, MetricRange>>;
}

const FEATURE_KEYS = new Set(FEATURE_DEFS.map((f) => f.key));

/**
 * Условия ↔ query-параметры адресной строки (`?area=30&frost=15&noise=24&
 * budget=max-2000&f=wifi,ion`) — открытый пункт сайта («поделиться подбором»,
 * см. `_dev/AC-CONSTRUCTOR.md`). Синхронизирует `HomePage` (только пока
 * открыта вкладка «Конструктор»), сами функции роутер не трогают.
 */
export function encodeConditions(c: Conditions): URLSearchParams {
  const params = new URLSearchParams();
  params.set('area', String(c.area));
  if (c.frost !== null) params.set('frost', String(c.frost));
  if (c.noise !== null) params.set('noise', String(c.noise));
  if (c.budget) params.set('budget', budgetKey(c.budget));
  if (c.features.length > 0) params.set('f', c.features.join(','));
  for (const { key } of METRIC_DEFS) {
    const range = c.metrics?.[key];
    if (range?.min !== null && range?.min !== undefined) params.set(`${key}Min`, String(range.min));
    if (range?.max !== null && range?.max !== undefined) params.set(`${key}Max`, String(range.max));
  }
  return params;
}

function intParam(params: URLSearchParams, key: string): number | null {
  const raw = params.get(key);
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** null — в адресе нет (валидного) подбора, значит открывать обычный дефолт. */
export function decodeConditions(params: URLSearchParams): Conditions | null {
  const area = intParam(params, 'area');
  if (area === null || !ROOMS.includes(area)) return null;

  const budgetRaw = params.get('budget');
  const maxMatch = budgetRaw?.match(/^max-(\d+)$/);
  const minMatch = budgetRaw?.match(/^min-(\d+)$/);
  const budget: Budget | null = maxMatch ? { max: Number(maxMatch[1]) } : minMatch ? { min: Number(minMatch[1]) } : null;

  const features = (params.get('f') ?? '').split(',').filter((k) => FEATURE_KEYS.has(k));

  const metrics: Conditions['metrics'] = {};
  for (const { key } of METRIC_DEFS) {
    const min = decimalParam(params, `${key}Min`);
    const max = decimalParam(params, `${key}Max`);
    if (min !== null || max !== null) metrics[key] = { min, max };
  }
  return { area, frost: intParam(params, 'frost'), noise: intParam(params, 'noise'), budget, features,
    ...(Object.keys(metrics).length ? { metrics } : {}) };
}

function decimalParam(params: URLSearchParams, key: string): number | null {
  const raw = params.get(key);
  if (raw === null || raw.trim() === '') return null;
  const value = Number(raw.replace(',', '.'));
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export interface ScoredModel {
  model: ConstructorModel;
  /** Что совпало (для карточки). */
  got: string[];
  /** Чего не хватает (пометки в списке «остальных»). */
  miss: string[];
}

export interface Evaluation {
  /** Модели, подходящие по площади. */
  fits: ConstructorModel[];
  /** Число условий помимо площади. */
  total: number;
  full: ScoredModel[];
  top: ScoredModel[];
  rest: ScoredModel[];
  /**
   * Модели соседнего класса площади (на класс мощнее выбранной комнаты) с
   * полным совпадением остальных условий — «с запасом» (владелец решил:
   * отдельным блоком под основным списком, не смешивать с top/rest — тот же
   * приём, что и точный класс не теряет). См. `_dev/AC-CONSTRUCTOR.md` сайта,
   * «нет учёта соседнего класса площади».
   */
  margin: ScoredModel[];
}

export type PriceOrder = 'expensive' | 'budget';

// Что совпало/не хватает у модели по условиям, кроме площади (её проверяют
// отдельно — сравнением areaClass, см. evaluate). Общая для точного и
// соседнего (margin) класса площади.
function scoreModel(model: ConstructorModel, c: Conditions): ScoredModel {
  const got: string[] = [];
  const miss: string[] = [];
  if (c.frost !== null) {
    if (model.frost >= c.frost) got.push(`Обогрев до −${model.frost} °C`);
    else miss.push(`нет обогрева до −${c.frost} °C`);
  }
  if (c.noise !== null) {
    if (model.noise > 0 && model.noise <= c.noise) got.push(`Тихо: от ${model.noise} дБ`);
    else miss.push(`громче ${c.noise} дБ`);
  }
  if (c.budget !== null) {
    const b = c.budget;
    const okPrice = model.price > 0 && (b.max !== undefined ? model.price <= b.max : model.price > b.min);
    if (okPrice) got.push(`Цена ${budgetLabel(b)}`);
    // Предзаказ без цены — не «дороже», а «цена не назначена».
    else if (model.price <= 0) miss.push('цена не указана');
    else miss.push(b.max !== undefined ? `дороже ${b.max} ${CURRENCY}` : `дешевле ${b.min} ${CURRENCY}`);
  }
  for (const key of c.features) {
    if (model.features.includes(key)) got.push(featureLabel(key));
    else miss.push(`нет: ${featureLabel(key)}`);
  }
  for (const { key, label } of METRIC_DEFS) {
    const range = c.metrics?.[key];
    if (!range || (range.min === null && range.max === null)) continue;
    const value = model.metrics[key];
    const name = label.replace(', кВт', '');
    if (value !== null && (range.min === null || value >= range.min) && (range.max === null || value <= range.max)) {
      got.push(`${name}: ${value} кВт`);
    } else {
      miss.push(value === null ? `нет данных: ${label}` : `${name}: ${value} кВт вне диапазона`);
    }
  }
  return { model, got, miss };
}

// Модели без цены остаются в конце при обоих направлениях сортировки.
function byPrice(order: PriceOrder) {
  return (a: ScoredModel, b: ScoredModel) => {
    const ap = a.model.price;
    const bp = b.model.price;
    if (ap <= 0 && bp > 0) return 1;
    if (bp <= 0 && ap > 0) return -1;
    if (ap !== bp) return order === 'budget' ? ap - bp : bp - ap;
    return b.model.features.length - a.model.features.length || a.model.product.id - b.model.product.id;
  };
}

export function evaluate(models: ConstructorModel[], c: Conditions, priceOrder: PriceOrder = 'expensive'): Evaluation {
  const cls = roomClass(c.area);
  const fits = models.filter((m) => m.areaClass === cls);
  const metricCount = METRIC_DEFS.filter(({ key }) => {
    const range = c.metrics?.[key];
    return range && (range.min !== null || range.max !== null);
  }).length;
  const total = (c.frost !== null ? 1 : 0) + (c.noise !== null ? 1 : 0) + (c.budget !== null ? 1 : 0) + c.features.length + metricCount;

  const scored = fits.map((model) => scoreModel(model, c));

  const full = scored.filter((s) => s.miss.length === 0).sort(byPrice(priceOrder));
  const top = full.slice(0, 3);
  const rest = scored
    .filter((s) => !top.includes(s))
    .sort(byPrice(priceOrder));

  const margin = models
    .filter((m) => m.areaClass === cls + 1)
    .map((model) => scoreModel(model, c))
    .filter((s) => s.miss.length === 0)
    .sort(byPrice(priceOrder))
    .slice(0, 3);

  return { fits, total, full, top, rest, margin };
}

/**
 * «Серое» значение: если его выбрать, ни одной модели с полным совпадением
 * не останется. Уже выбранное серым не бывает, как и «Не важно».
 */
export function isDeadChoice(models: ConstructorModel[], c: Conditions, patch: Partial<Conditions>, isSelected: boolean): boolean {
  if (isSelected) return false;
  return evaluate(models, { ...c, ...patch }).full.length === 0;
}

export function specLine(model: ConstructorModel): string {
  const parts = [AREA_LABELS[model.areaClass]];
  if (model.frost) parts.push(`до −${model.frost} °C`);
  if (model.noise) parts.push(`${model.noise} дБ`);
  return parts.join(' · ');
}
