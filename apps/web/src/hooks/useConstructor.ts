import { useCallback, useMemo, useState } from 'react';
import type { Product } from '@zenair/shared';
import {
  budgetLabel,
  buildCatalogInfo,
  buildModels,
  evaluate,
  FEATURE_DEFS,
  featureLabel,
  productKind,
  roomLabel,
  type Budget,
  type CatalogInfo,
  type Conditions,
  type ConstructorModel,
  type Evaluation,
  type MetricKey,
  type MetricRange,
  type PriceOrder,
  type ProductKind,
} from '../lib/constructor';

const INITIAL: Conditions = { area: 30, frost: null, noise: null, budget: null, features: [] };
// «Отменить» помнит не больше стольких шагов (как на сайте).
const HISTORY_LIMIT = 30;

interface HistoryStep {
  label: string;
  conditions: Conditions;
}

export interface UseConstructorReturn {
  models: ConstructorModel[];
  category: ProductKind;
  setCategory: (category: ProductKind) => void;
  brands: { name: string; logoUrl?: string }[];
  brand: string | null;
  setBrand: (brand: string | null) => void;
  categoryCounts: Record<ProductKind, number>;
  componentProducts: Product[];
  catalog: CatalogInfo;
  conditions: Conditions;
  evaluation: Evaluation;
  priceOrder: PriceOrder;
  setPriceOrder: (order: PriceOrder) => void;
  showAll: boolean;
  showMore: () => void;
  /** Подпись последнего шага, который можно отменить; null — отменять нечего. */
  undoLabel: string | null;
  undo: () => void;
  reset: () => void;
  setArea: (area: number) => void;
  setFrost: (frost: number | null) => void;
  setNoise: (noise: number | null) => void;
  setBudget: (budget: Budget | null) => void;
  toggleFeature: (key: string) => void;
  setMetricRange: (key: MetricKey, range: MetricRange) => void;
}

/**
 * Состояние вкладки «Конструктор». Живёт в HomePage (как usePromo), а не в
 * панели: при переходе в КП по кнопке «В КП» и обратно подбор не теряется.
 * `initial` — подбор, восстановленный из адресной строки (см.
 * `decodeConditions`), если по ссылке открыли уже готовый набор условий.
 */
export function useConstructor(products: Product[] | undefined, initial?: Conditions, initialCategory: ProductKind = 'conditioner'): UseConstructorReturn {
  const [category, setCategory] = useState<ProductKind>(initialCategory);
  const [brand, setBrand] = useState<string | null>(null);
  const [priceOrder, setPriceOrder] = useState<PriceOrder>('expensive');
  const [conditions, setConditions] = useState<Conditions>(initial ?? INITIAL);
  const categoryCounts = useMemo(() => {
    const counts: Record<ProductKind, number> = { conditioner: 0, heatPump: 0, indoor: 0, outdoor: 0 };
    for (const product of products ?? []) if (product.active) counts[productKind(product)] += 1;
    return counts;
  }, [products]);
  const categoryProducts = useMemo(() => (products ?? []).filter((product) => product.active && productKind(product) === category), [products, category]);
  const brands = useMemo(() => {
    const found = new Map<string, { name: string; logoUrl?: string }>();
    for (const product of categoryProducts) {
      const name = product.brand.trim();
      if (!name) continue;
      const existing = found.get(name);
      if (!existing || (!existing.logoUrl && product.attributes.brandLogoUrl)) {
        found.set(name, { name, logoUrl: product.attributes.brandLogoUrl });
      }
    }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [categoryProducts]);
  const selectedProducts = useMemo(() => categoryProducts.filter((product) => brand === null || product.brand.trim() === brand), [categoryProducts, brand]);
  const models = useMemo(() => buildModels(selectedProducts), [selectedProducts]);
  const componentProducts = useMemo(() => selectedProducts
    .filter((product) => {
      const budget = conditions.budget;
      return !budget || (product.price > 0 && (budget.max !== undefined ? product.price <= budget.max : product.price > budget.min));
    })
    .sort((a, b) => (a.price || Number.MAX_SAFE_INTEGER) - (b.price || Number.MAX_SAFE_INTEGER)), [selectedProducts, conditions.budget]);
  const catalog = useMemo(() => {
    const info = buildCatalogInfo(models);
    for (const key of conditions.features) {
      if (info.features.some((feature) => feature.key === key)) continue;
      const definition = FEATURE_DEFS.find((feature) => feature.key === key);
      if (definition) info.features.push({ ...definition, count: 0 });
    }
    if (conditions.frost !== null && !info.frostSteps.includes(conditions.frost)) {
      info.frostSteps.push(conditions.frost);
      info.frostSteps.sort((a, b) => a - b);
    }
    return info;
  }, [models, conditions.features, conditions.frost]);
  const [history, setHistory] = useState<HistoryStep[]>([]);
  const [showAll, setShowAll] = useState(false);
  const evaluation = useMemo(() => evaluate(models, conditions, priceOrder), [models, conditions, priceOrder]);

  const commit = useCallback(
    (label: string, next: Conditions) => {
      setHistory((prev) => [...prev, { label, conditions }].slice(-HISTORY_LIMIT));
      setConditions(next);
    },
    [conditions],
  );

  return {
    models,
    category,
    setCategory: (next) => { setCategory(next); setBrand(null); setShowAll(false); },
    brands,
    brand,
    setBrand: (next) => { setBrand(next); setShowAll(false); },
    categoryCounts,
    componentProducts,
    catalog,
    conditions,
    evaluation,
    priceOrder,
    setPriceOrder,
    showAll,
    showMore: () => setShowAll(true),
    undoLabel: history.length > 0 ? history[history.length - 1]!.label : null,
    undo: () => {
      const last = history[history.length - 1];
      if (!last) return;
      setHistory(history.slice(0, -1));
      setConditions(last.conditions);
    },
    reset: () => {
      const { area } = conditions;
      const dirty = conditions.frost !== null || conditions.noise !== null || conditions.budget !== null || conditions.features.length > 0 ||
        Object.values(conditions.metrics ?? {}).some((range) => range && (range.min !== null || range.max !== null));
      // Сброс убирает условия, площадь остаётся — как на сайте.
      if (dirty) commit('Сброс', { ...INITIAL, area });
    },
    setArea: (area) => commit(`Площадь: ${roomLabel(area)}`, { ...conditions, area }),
    setFrost: (frost) => commit('Обогрев', { ...conditions, frost }),
    setNoise: (noise) => commit('Тишина', { ...conditions, noise }),
    setBudget: (budget) => commit(budget ? `Бюджет: ${budgetLabel(budget)}` : 'Бюджет', { ...conditions, budget }),
    toggleFeature: (key) =>
      commit(featureLabel(key), {
        ...conditions,
        features: conditions.features.includes(key) ? conditions.features.filter((k) => k !== key) : [...conditions.features, key],
      }),
    setMetricRange: (key, range) => {
      const metrics = { ...conditions.metrics };
      if (range.min === null && range.max === null) delete metrics[key];
      else metrics[key] = range;
      commit('Дополнительные фильтры', { ...conditions, metrics });
    },
  };
}
