import { describe, it, expect } from 'vitest';
import type { InstallationWork } from '@zenair/shared';
import { buildWorkSnapshots } from './quoteWorks';

const works: InstallationWork[] = [
  { id: 1, code: 'base', title: 'Монтаж оборудования', defaultPrice: 450, isBase: true, sortOrder: 0 },
  { id: 2, code: 'wall-groove', title: 'Штробление стен', defaultPrice: 80, isBase: false, sortOrder: 1 },
  { id: 3, code: 'drainage-pump', title: 'Монтаж дренажного насоса', defaultPrice: 280, isBase: false, sortOrder: 2 },
];

describe('buildWorkSnapshots', () => {
  it('без списка работ возвращает пустой массив', () => {
    expect(buildWorkSnapshots(undefined, {}, 2)).toEqual([]);
  });

  it('базовая работа всегда попадает в снепшот с qty = кол-во кондиционеров', () => {
    const result = buildWorkSnapshots(works, {}, 3);
    expect(result).toEqual([{ code: 'base', title: 'Монтаж оборудования', price: 450, qty: 3, isBase: true }]);
  });

  it('обычные работы с qty > 0 попадают в снепшот, с qty = 0 — нет, и идут перед базовой', () => {
    const result = buildWorkSnapshots(works, { 'wall-groove': { qty: 2 }, 'drainage-pump': { qty: 0 } }, 1);
    expect(result).toEqual([
      { code: 'wall-groove', title: 'Штробление стен', price: 80, qty: 2, isBase: false },
      { code: 'base', title: 'Монтаж оборудования', price: 450, qty: 1, isBase: true },
    ]);
  });

  it('переопределённая цена учитывается и в базовой, и в обычных работах', () => {
    const result = buildWorkSnapshots(works, { base: { price: 500 }, 'wall-groove': { qty: 1, price: 100 } }, 2);
    expect(result).toEqual([
      { code: 'wall-groove', title: 'Штробление стен', price: 100, qty: 1, isBase: false },
      { code: 'base', title: 'Монтаж оборудования', price: 500, qty: 2, isBase: true },
    ]);
  });

  it('если базовой работы нет в списке — снепшот строится только из остальных', () => {
    const withoutBase = works.filter((w) => !w.isBase);
    const result = buildWorkSnapshots(withoutBase, { 'wall-groove': { qty: 1 } }, 5);
    expect(result).toEqual([{ code: 'wall-groove', title: 'Штробление стен', price: 80, qty: 1, isBase: false }]);
  });
});
