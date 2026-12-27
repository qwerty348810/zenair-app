import { describe, it, expect } from 'vitest';
import type { Product } from '@zenair/shared';
import {
  buildCatalogInfo,
  buildModels,
  decodeConditions,
  encodeConditions,
  evaluate,
  isDeadChoice,
  parseAreaClass,
  parseFrost,
  parseNoise,
  parseMetric,
  productKind,
  BUDGET_STEPS,
  roomClass,
  type Conditions,
} from './constructor';

let nextId = 1;
function product(overrides: Partial<Product> & { attributes?: Product['attributes'] } = {}): Product {
  const id = nextId++;
  return {
    id,
    wcId: id,
    sku: null,
    name: `Модель ${id}`,
    brand: 'Gree',
    series: null,
    price: 1500,
    imageUrl: null,
    active: true,
    ...overrides,
    attributes: { area: '25–35 м²', minTemp: '-15°C', noiseInner: '25', ...overrides.attributes },
  };
}

const base: Conditions = { area: 30, frost: null, noise: null, budget: null, features: [] };

describe('парсеры значений каталога', () => {
  it.each([
    ['до 25 м²', 0],
    ['до 15 м²', 0],
    ['до 35 м²', 1],
    ['25–35 м²', 1],
    ['35-50 м²', 2],
    ['до 40 м²', 2],
    ['50–70 м²', 3],
    ['до 70 м²', 3],
    ['70 м²', 3],
    ['15-20 м²', 0],
    ['до 75 м²', 4],
    ['72 м²', 4],
    ['70+ м²', 4],
    ['162 м²', 4],
  ])('площадь «%s» → класс %i', (area, cls) => {
    expect(parseAreaClass(area)).toBe(cls);
  });

  it('пустая или нечисловая площадь — без класса', () => {
    expect(parseAreaClass(undefined)).toBeNull();
    expect(parseAreaClass('')).toBeNull();
    expect(parseAreaClass('большая')).toBeNull();
  });

  it('мороз: «-20°C» → 20, «Нет обогрева» и пусто → 0', () => {
    expect(parseFrost('-20°C')).toBe(20);
    expect(parseFrost('-7°C')).toBe(7);
    expect(parseFrost('Нет обогрева')).toBe(0);
    expect(parseFrost(undefined)).toBe(0);
  });

  it('шум: число, диапазон (нижняя граница), дробное, «57/54»', () => {
    expect(parseNoise('17')).toBe(17);
    expect(parseNoise('25-43')).toBe(25);
    expect(parseNoise('23.5')).toBe(23);
    expect(parseNoise('57/54')).toBe(57);
    expect(parseNoise(undefined)).toBe(0);
  });

  it('roomClass совпадает с границами классов', () => {
    expect([15, 25, 26, 35, 36, 50, 51, 70, 71, 80].map(roomClass)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
});

describe('buildModels / buildCatalogInfo', () => {
  it('склеивает флаги wifi/inverter с features, пропускает неактивные и без площади, сохраняет отдельные товары с одинаковым названием', () => {
    const a = product({ name: 'A', attributes: { wifi: true, inverter: true, features: ['ion'] } });
    const duplicate = product({ name: 'A', wcId: null });
    const inactive = product({ name: 'B', active: false });
    const noArea = product({ name: 'C', attributes: { area: undefined } });

    const models = buildModels([a, duplicate, inactive, noArea]);

    expect(models).toHaveLength(2);
    expect(models[0]!.features).toEqual(['ion', 'wifi', 'inverter']);
    expect(models.map((model) => model.product.id)).toEqual([a.id, duplicate.id]);
  });

  it('мощность: берёт номинал из строки с диапазоном и запятой', () => {
    expect(parseMetric('2,50 (0,50 ~ 3,25)')).toBe(2.5);
    expect(parseMetric('0,82')).toBe(0.82);
    expect(parseMetric('нет данных')).toBeNull();
  });

  it('разделяет комплекты, тепловые насосы и отдельные блоки', () => {
    expect(productKind(product({ name: 'Сплит-система Gree' }))).toBe('conditioner');
    expect(productKind(product({ name: 'Внутренний блок мульти-сплит LG' }))).toBe('indoor');
    expect(productKind(product({ name: 'Наружный блок мульти-сплит LG' }))).toBe('outdoor');
    expect(productKind(product({ name: 'Насос X', attributes: { categories: ['Тепловые насосы'] } }))).toBe('heatPump');
    expect(productKind(product({ name: 'Тепловой насос KingHome' }))).toBe('heatPump');
  });

  it('предлагает новые границы бюджета', () => {
    expect(BUDGET_STEPS).toEqual([1000, 1500, 2000, 2500, 3000, 3500, 4000]);
  });

  it('плитки — по популярности, пустые скрыты; пороги мороза только от 15 и без повторов', () => {
    const models = buildModels([
      product({ attributes: { features: ['ion', 'uv'], minTemp: '-20°C' } }),
      product({ attributes: { features: ['ion'], minTemp: '-25°C' } }),
      product({ attributes: { minTemp: '-7°C' } }),
      product({ attributes: { minTemp: '-20°C' } }),
    ]);

    const info = buildCatalogInfo(models);

    expect(info.features.map((f) => [f.key, f.count])).toEqual([
      ['ion', 2],
      ['uv', 1],
    ]);
    // −7 отбрасывается (порог только от 15), повторы схлопнуты.
    expect(info.frostSteps).toEqual([20, 25]);
  });
});

describe('evaluate', () => {
  const models = buildModels([
    product({ name: 'Дешёвая', price: 1200, attributes: { wifi: true, features: ['ion'] } }),
    product({ name: 'Богатая', price: 2500, attributes: { wifi: true, inverter: true, features: ['ion', 'uv', 'selfclean'] } }),
    product({ name: 'Средняя', price: 1800, attributes: { wifi: true, features: ['ion', 'uv'] } }),
    product({ name: 'Без Wi-Fi', price: 1000, attributes: { features: ['ion'] } }),
    product({ name: 'Другая площадь', attributes: { area: 'до 25 м²', wifi: true, features: ['ion'] } }),
    product({ name: 'Предзаказ', price: 0, attributes: { wifi: true, features: ['ion'], preorder: true } }),
  ]);
  const names = (list: { model: { product: Product } }[]) => list.map((s) => s.model.product.name);

  it('без условий — все модели под площадь, полных совпадений «по условиям» нет', () => {
    const ev = evaluate(models, base);
    expect(ev.fits).toHaveLength(5);
    expect(ev.total).toBe(0);
  });

  it('дополнительные диапазоны учитывают номинальную мощность и отсутствие данных', () => {
    const items = buildModels([
      product({ name: 'Подходит', attributes: { powerKw: '3,20 (0,8~3,8)', powerKwHeat: '3,50', consumptionCoolKw: '0,82', consumptionHeatKw: '0,95' } }),
      product({ name: 'Выше диапазона', attributes: { powerKw: '5,20', powerKwHeat: '5,50', consumptionCoolKw: '1,5', consumptionHeatKw: '1,6' } }),
      product({ name: 'Без данных' }),
    ]);
    const conditions: Conditions = { ...base, metrics: { powerCool: { min: 3, max: 4 }, consumptionHeat: { min: null, max: 1 } } };
    const ev = evaluate(items, conditions);

    expect(ev.total).toBe(2);
    expect(ev.full.map((entry) => entry.model.product.name)).toEqual(['Подходит']);
    expect(ev.rest.find((entry) => entry.model.product.name === 'Без данных')?.miss).toContain('нет данных: Мощность на охлаждение, кВт');
    expect(decodeConditions(encodeConditions(conditions))).toEqual(conditions);
  });

  it('полное совпадение: дорогие сначала, бюджетные по переключению, без цены в конце', () => {
    const ev = evaluate(models, { ...base, features: ['wifi', 'ion'] });

    expect(names(ev.full)).toEqual(['Богатая', 'Средняя', 'Дешёвая', 'Предзаказ']);
    expect(names(ev.top)).toEqual(['Богатая', 'Средняя', 'Дешёвая']);
    expect(names(ev.rest).at(-1)).toBe('Предзаказ');
    const budget = evaluate(models, { ...base, features: ['wifi', 'ion'] }, 'budget');
    expect(names(budget.full)).toEqual(['Дешёвая', 'Средняя', 'Богатая', 'Предзаказ']);
    expect(names(budget.top)).toEqual(['Дешёвая', 'Средняя', 'Богатая']);
  });

  it('«остальные» с пометкой, чего не хватает, отсортированы по числу совпавшего', () => {
    const ev = evaluate(models, { ...base, features: ['wifi', 'uv'] });

    expect(names(ev.full)).toEqual(['Богатая', 'Средняя']);
    const noWifi = ev.rest.find((s) => s.model.product.name === 'Без Wi-Fi')!;
    expect(noWifi.miss).toEqual(['нет: Wi-Fi', 'нет: УФ-обработка']);
    expect(noWifi.got).toEqual([]);
    const cheap = ev.rest.find((s) => s.model.product.name === 'Дешёвая')!;
    expect(cheap.got).toEqual(['Wi-Fi']);
    expect(cheap.miss).toEqual(['нет: УФ-обработка']);
  });

  it('бюджет: «до N» и «свыше N»; предзаказ без цены — «цена не указана», а не «дороже»', () => {
    const upTo = evaluate(models, { ...base, budget: { max: 1500 } });
    // Среди подходящих моделей порядок задаёт цена.
    expect(names(upTo.full)).toEqual(['Дешёвая', 'Без Wi-Fi']);
    const preorder = upTo.rest.find((s) => s.model.product.name === 'Предзаказ')!;
    expect(preorder.miss).toEqual(['цена не указана']);
    expect(upTo.rest.find((s) => s.model.product.name === 'Богатая')!.miss).toEqual(['дороже 1500 BYN']);

    const above = evaluate(models, { ...base, budget: { min: 2000 } });
    expect(names(above.full)).toEqual(['Богатая']);
    expect(above.rest.find((s) => s.model.product.name === 'Дешёвая')!.miss).toEqual(['дешевле 2000 BYN']);
  });

  it('мороз и тишина', () => {
    const cold = buildModels([
      product({ name: 'Морозостойкая', attributes: { minTemp: '-25°C', noiseInner: '19' } }),
      product({ name: 'Обычная', attributes: { minTemp: '-15°C', noiseInner: '30' } }),
      product({ name: 'Без данных', attributes: { minTemp: undefined, noiseInner: undefined } }),
    ]);

    const ev = evaluate(cold, { ...base, frost: 20, noise: 24 });

    expect(names(ev.full)).toEqual(['Морозостойкая']);
    const plain = ev.rest.find((s) => s.model.product.name === 'Обычная')!;
    expect(plain.miss).toEqual(['нет обогрева до −20 °C', 'громче 24 дБ']);
    // Нет данных о шуме — не «тихая».
    expect(ev.rest.find((s) => s.model.product.name === 'Без данных')!.miss).toEqual(['нет обогрева до −20 °C', 'громче 24 дБ']);
  });
});

describe('evaluate — margin (класс площади мощнее, «с запасом»)', () => {
  const models = buildModels([
    product({ name: 'Своя площадь', attributes: { area: '25–35 м²', features: ['ion'] } }),
    product({ name: 'Мощнее, богаче', price: 2500, attributes: { area: '35–50 м²', features: ['ion', 'wifi'] } }),
    product({ name: 'Мощнее, дешевле', price: 1200, attributes: { area: '35–50 м²', features: ['ion'] } }),
    product({ name: 'Мощнее, не подходит', attributes: { area: '35–50 м²', features: [] } }),
    product({ name: 'Ещё мощнее (через класс)', attributes: { area: '50–70 м²', features: ['ion'] } }),
  ]);
  const names = (list: { model: { product: Product } }[]) => list.map((s) => s.model.product.name);

  it('соседний класс (на один выше) — отдельно от fits/full/top/rest, только полные совпадения остальных условий', () => {
    const ev = evaluate(models, { ...base, features: ['ion'] });

    expect(ev.fits.map((m) => m.product.name)).toEqual(['Своя площадь']);
    expect(names(ev.margin)).toEqual(['Мощнее, богаче', 'Мощнее, дешевле']);
    // Класс через один — не «соседний», в margin не попадает.
    expect(names(ev.margin)).not.toContain('Ещё мощнее (через класс)');
    // Не смешивается с основным подбором.
    expect(names(ev.top).concat(names(ev.rest))).not.toEqual(expect.arrayContaining(['Мощнее, богаче']));
  });

  it('сортировка соседнего класса тоже следует выбранному направлению цены', () => {
    const ev = evaluate(models, { ...base, features: ['ion'] });
    expect(names(ev.margin)).toEqual(['Мощнее, богаче', 'Мощнее, дешевле']);
    expect(names(evaluate(models, { ...base, features: ['ion'] }, 'budget').margin)).toEqual(['Мощнее, дешевле', 'Мощнее, богаче']);
  });

  it('нет соседнего класса выше топового («от 70 м²») — margin пуст', () => {
    const topClass = buildModels([product({ attributes: { area: '70+ м²' } })]);
    const ev = evaluate(topClass, { ...base, area: 80 });
    expect(ev.margin).toEqual([]);
  });

  it('ограничение до 3 моделей, как и top', () => {
    const many = buildModels(
      Array.from({ length: 5 }, (_, i) => product({ name: `Мощная ${i}`, price: 1000 + i, attributes: { area: '35–50 м²' } })),
    );
    const ev = evaluate(many, base);
    expect(ev.margin).toHaveLength(3);
  });
});

describe('isDeadChoice', () => {
  const models = buildModels([product({ attributes: { features: ['ion'] } }), product({ attributes: { features: ['uv'] } })]);

  it('«серое», если после выбора не останется ни одной модели', () => {
    const c: Conditions = { ...base, features: ['ion'] };
    expect(isDeadChoice(models, c, { features: ['ion', 'uv'] }, false)).toBe(true);
    expect(isDeadChoice(models, base, { features: ['uv'] }, false)).toBe(false);
  });

  it('уже выбранное серым не бывает', () => {
    expect(isDeadChoice(models, { ...base, features: ['ion'] }, { features: ['ion'] }, true)).toBe(false);
  });
});

describe('условия ↔ адресная строка (ссылка «поделиться подбором»)', () => {
  it('только площадь — минимальная ссылка', () => {
    expect(encodeConditions(base).toString()).toBe('area=30');
    expect(decodeConditions(new URLSearchParams('area=30'))).toEqual(base);
  });

  it('полный набор условий — туда и обратно без потерь', () => {
    const full: Conditions = { area: 60, frost: 20, noise: 24, budget: { max: 2000 }, features: ['ion', 'wifi'] };
    const params = encodeConditions(full);
    expect(params.toString()).toBe('area=60&frost=20&noise=24&budget=max-2000&f=ion%2Cwifi');
    expect(decodeConditions(params)).toEqual(full);
  });

  it('бюджет «свыше N»', () => {
    const withMin: Conditions = { ...base, budget: { min: 4000 } };
    expect(decodeConditions(encodeConditions(withMin))).toEqual(withMin);
  });

  it('нет area — не подбор по ссылке (null)', () => {
    expect(decodeConditions(new URLSearchParams())).toBeNull();
  });

  it('area не из списка комнат — null (битая/чужая ссылка)', () => {
    expect(decodeConditions(new URLSearchParams('area=999'))).toBeNull();
  });

  it('неизвестный ключ функции в f= — молча отбрасывается', () => {
    expect(decodeConditions(new URLSearchParams('area=30&f=ion,unknown-key'))).toEqual({ ...base, features: ['ion'] });
  });
});
