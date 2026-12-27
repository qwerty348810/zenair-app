import { describe, it, expect } from 'vitest';
import type { Product } from '@zenair/shared';
import { filterProducts, matchesQuery, sortByName } from './productSearch';

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 1,
    wcId: 1,
    sku: null,
    name: 'Gree Amber Prestige GWH09YE',
    brand: 'Gree',
    series: 'Amber Prestige',
    price: 1350,
    imageUrl: null,
    active: true,
    attributes: { area: '25–35 м²' },
    ...overrides,
  };
}

describe('matchesQuery', () => {
  it('пустой запрос подходит всем', () => {
    expect(matchesQuery(product(), '   ')).toBe(true);
  });

  it('ищет по названию без учёта регистра', () => {
    expect(matchesQuery(product(), 'gwh09')).toBe(true);
    expect(matchesQuery(product(), 'GWH24')).toBe(false);
  });

  it('ищет по бренду, серии и артикулу', () => {
    const p = product({ sku: 'GWH09YE-K3DNA1A' });
    expect(matchesQuery(p, 'gree')).toBe(true);
    expect(matchesQuery(p, 'amber')).toBe(true);
    expect(matchesQuery(p, 'k3dna')).toBe(true);
  });

  it('все слова запроса должны найтись, порядок не важен', () => {
    expect(matchesQuery(product(), 'gree 09')).toBe(true);
    expect(matchesQuery(product(), '09 gree')).toBe(true);
    expect(matchesQuery(product(), 'gree tcl')).toBe(false);
  });
});

describe('filterProducts', () => {
  const gree = product({ id: 1, attributes: { area: '25–35 м²' } });
  const tcl = product({
    id: 2,
    name: 'TCL X-Fresh TAC-09CHSD',
    brand: 'TCL',
    series: 'X-Fresh',
    attributes: { area: '50–70 м²' },
  });
  const noArea = product({ id: 3, name: 'Midea Blanc MSAG-09N8D6', brand: 'Midea', series: null, attributes: {} });

  it('фильтр по классу площади оставляет только свой класс', () => {
    expect(filterProducts([gree, tcl], '', 1).map((p) => p.id)).toEqual([1]);
    expect(filterProducts([gree, tcl], '', 3).map((p) => p.id)).toEqual([2]);
  });

  it('без класса площади фильтруется только запросом', () => {
    expect(filterProducts([gree, tcl], 'tcl', null).map((p) => p.id)).toEqual([2]);
  });

  it('модель без распознанной площади в фильтр по площади не попадает', () => {
    expect(filterProducts([noArea], '', 1)).toEqual([]);
    expect(filterProducts([noArea], '', null)).toHaveLength(1);
  });

  it('запрос и площадь работают вместе', () => {
    expect(filterProducts([gree, tcl], '09', 1).map((p) => p.id)).toEqual([1]);
    expect(filterProducts([gree, tcl], '09', 3).map((p) => p.id)).toEqual([2]);
  });
});

describe('sortByName', () => {
  it('сортирует по названию и не мутирует исходный массив', () => {
    const list = [product({ id: 2, name: 'TCL X-Fresh' }), product({ id: 1, name: 'Gree Amber' })];
    expect(sortByName(list).map((p) => p.id)).toEqual([1, 2]);
    expect(list.map((p) => p.id)).toEqual([2, 1]);
  });
});
