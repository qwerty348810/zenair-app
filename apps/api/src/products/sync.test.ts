import { describe, it, expect, vi, beforeEach } from 'vitest';

interface WcFixture {
  id: number;
  permalink?: string;
  sku: string;
  name: string;
  price: string;
  images: { src: string }[];
  brands: { id: number; name: string }[];
  categories?: { id: number; name: string }[];
  tags?: { id: number; name: string }[];
  attributes: unknown[];
  meta_data: unknown[];
}

function wcProduct(overrides: Partial<WcFixture> & { id: number }): WcFixture {
  return {
    sku: '',
    name: `Модель ${overrides.id}`,
    price: '1000',
    images: [],
    brands: [
      { id: 1, name: 'Gree' },
      { id: 2, name: 'Amber' },
    ],
    attributes: [],
    meta_data: [],
    ...overrides,
  };
}

let wcProducts: WcFixture[] = [];

// Термины брендов/серий, разбитые по страницам (по умолчанию — одна страница).
// У бренда (не серии) обычно есть логотип (image) — WooCommerce Brands.
let brandPages: { id: number; name: string; parent: number; image?: { src: string } }[][] = [
  [
    { id: 1, name: 'Gree', parent: 0, image: { src: 'https://zenair.by/logo-gree.png' } },
    { id: 2, name: 'Amber', parent: 1 },
  ],
];

// Термины атрибута pa_attr_functions: 121 и 123 входят в плитку «ion», 74 — в «selfclean»
// (реальные ID из featureFamilies.json), 999 — функция вне плиток.
const functionTerms = [
  { id: 121, name: 'Ионизатор воздуха' },
  { id: 123, name: 'Генератор ионов' },
  { id: 74, name: 'Самоочистка' },
  { id: 999, name: 'Что-то без плитки' },
];

const wcGetPage = vi.fn(async (path: string) => {
  if (path === '/products/attributes') {
    return { data: [{ id: 23, slug: 'pa_attr_functions' }], totalPages: 1 };
  }
  if (path.startsWith('/products/attributes/23/terms')) {
    return { data: functionTerms, totalPages: 1 };
  }
  if (path.startsWith('/products/brands')) {
    const page = Number(new URL(path, 'http://x').searchParams.get('page') ?? 1);
    return { data: brandPages[page - 1] ?? [], totalPages: brandPages.length };
  }
  return { data: wcProducts, totalPages: 1 };
});
vi.mock('../wc/client', () => ({ wcGetPage }));

const findFirstOrThrowVenue = vi.fn(async () => ({ id: 5 }));
const findManyProduct = vi.fn(async () => [{ id: 50, wcId: 100 }]);
const createProduct = vi.fn(async (_args: { data: { wcId: number; attributes: Record<string, unknown> } }) => ({}));
vi.mock('../prisma', () => ({
  prisma: {
    venue: { findFirstOrThrow: findFirstOrThrowVenue },
    product: { findMany: findManyProduct, create: createProduct },
  },
}));

const rawUpdateProduct = vi.fn(async () => undefined);
const rawDeactivateProductsNotIn = vi.fn(async () => 2);
vi.mock('../rawDb', () => ({ rawUpdateProduct, rawDeactivateProductsNotIn }));

const { syncProductsFromWooCommerce } = await import('./sync');

beforeEach(() => {
  brandPages = [
    [
      { id: 1, name: 'Gree', parent: 0, image: { src: 'https://zenair.by/logo-gree.png' } },
      { id: 2, name: 'Amber', parent: 1 },
    ],
  ];
  rawUpdateProduct.mockClear();
  rawDeactivateProductsNotIn.mockClear();
  createProduct.mockClear();
});

describe('syncProductsFromWooCommerce', () => {
  it('существующий товар обновляет сырым SQL, новый создаёт через Prisma, снятые деактивирует', async () => {
    wcProducts = [wcProduct({ id: 100, price: '2500' }), wcProduct({ id: 101, price: '3000' })];

    const result = await syncProductsFromWooCommerce();

    expect(rawUpdateProduct).toHaveBeenCalledTimes(1);
    expect(rawUpdateProduct).toHaveBeenCalledWith(50, expect.objectContaining({ price: 2500, brand: 'Gree', series: 'Amber', venueId: 5 }));
    expect(createProduct).toHaveBeenCalledTimes(1);
    expect(createProduct).toHaveBeenCalledWith({ data: expect.objectContaining({ wcId: 101, price: 3000 }) });
    expect(rawDeactivateProductsNotIn).toHaveBeenCalledWith([100, 101]);
    expect(result).toMatchObject({ total: 2, upserted: 2, deactivated: 2 });
  });

  it('HTML-сущности в названии, бренде и серии декодируются при синке', async () => {
    wcProducts = [
      wcProduct({
        id: 100,
        name: 'Cooper&amp;Hunter кассетный CHML&#8209;IC24RK',
        brands: [
          { id: 1, name: 'Cooper&amp;Hunter' },
          { id: 2, name: 'Classic&amp;Slim' },
        ],
      }),
    ];

    await syncProductsFromWooCommerce();

    expect(rawUpdateProduct).toHaveBeenCalledWith(
      50,
      expect.objectContaining({
        name: 'Cooper&Hunter кассетный CHML\u2011IC24RK',
        brand: 'Cooper&Hunter',
        series: 'Classic&Slim',
      }),
    );
  });

  it('цена не указана (пустая или 0) — предзаказ; с ценой — флага нет', async () => {
    wcProducts = [
      wcProduct({ id: 100, price: '' }),
      wcProduct({ id: 101, price: '0' }),
      wcProduct({ id: 102, price: '1500' }),
    ];

    await syncProductsFromWooCommerce();

    expect(rawUpdateProduct).toHaveBeenCalledWith(50, expect.objectContaining({ price: 0, attributes: expect.objectContaining({ preorder: true }) }));
    expect(createProduct).toHaveBeenCalledWith({ data: expect.objectContaining({ wcId: 101, attributes: expect.objectContaining({ preorder: true }) }) });
    const priced = createProduct.mock.calls.find(([arg]) => arg.data.wcId === 102);
    expect(priced![0].data.attributes).not.toHaveProperty('preorder');
  });

  it('тег «Предзаказ» — предзаказ, даже если цена есть', async () => {
    wcProducts = [wcProduct({ id: 100, price: '1800', tags: [{ id: 1248, name: 'Предзаказ' }] })];

    await syncProductsFromWooCommerce();

    expect(rawUpdateProduct).toHaveBeenCalledWith(50, expect.objectContaining({ price: 1800, attributes: expect.objectContaining({ preorder: true }) }));
  });

  it('логотип бренда (image корневого термина) попадает в attributes.brandLogoUrl; нет логотипа — ключа нет', async () => {
    brandPages = [
      [
        { id: 1, name: 'Gree', parent: 0, image: { src: 'https://zenair.by/logo-gree.png' } },
        { id: 2, name: 'Amber', parent: 1 },
        { id: 3, name: 'NoLogo', parent: 0 },
        { id: 4, name: 'Series', parent: 3 },
      ],
    ];
    wcProducts = [wcProduct({ id: 100 }), wcProduct({ id: 101, brands: [{ id: 3, name: 'NoLogo' }, { id: 4, name: 'Series' }] })];

    await syncProductsFromWooCommerce();

    expect(rawUpdateProduct).toHaveBeenCalledWith(
      50,
      expect.objectContaining({ attributes: expect.objectContaining({ brandLogoUrl: 'https://zenair.by/logo-gree.png' }) }),
    );
    const noLogo = createProduct.mock.calls.find(([arg]) => arg.data.wcId === 101);
    expect(noLogo![0].data.attributes).not.toHaveProperty('brandLogoUrl');
  });

  it('читает термины брендов со всех страниц — бренд на 2-й странице не теряется', async () => {
    brandPages = [
      [{ id: 2, name: 'Amber', parent: 1 }],
      [{ id: 1, name: 'Gree', parent: 0 }],
    ];
    wcProducts = [wcProduct({ id: 100 })];

    const result = await syncProductsFromWooCommerce();

    expect(result.skipped).toEqual([]);
    expect(rawUpdateProduct).toHaveBeenCalledWith(50, expect.objectContaining({ brand: 'Gree', series: 'Amber' }));
  });

  it('плитки конструктора (features) считаются по ID терминов функций; без функций ключа нет', async () => {
    wcProducts = [
      wcProduct({
        id: 100,
        attributes: [{ slug: 'pa_attr_functions', name: 'Функции', options: ['Ионизатор воздуха', 'Самоочистка', 'Что-то без плитки'] }],
      }),
      wcProduct({ id: 101, attributes: [{ slug: 'pa_attr_functions', name: 'Функции', options: ['Что-то без плитки'] }] }),
    ];

    await syncProductsFromWooCommerce();

    expect(rawUpdateProduct).toHaveBeenCalledWith(50, expect.objectContaining({ attributes: expect.objectContaining({ features: ['ion', 'selfclean'] }) }));
    const noTiles = createProduct.mock.calls.find(([arg]) => arg.data.wcId === 101);
    expect(noTiles![0].data.attributes).not.toHaveProperty('features');
  });

  it('сохраняет категории для отделения тепловых насосов в конструкторе', async () => {
    wcProducts = [wcProduct({ id: 100, categories: [{ id: 7, name: 'Тепловые насосы' }] })];

    await syncProductsFromWooCommerce();

    expect(rawUpdateProduct).toHaveBeenCalledWith(50, expect.objectContaining({
      attributes: expect.objectContaining({ categories: ['Тепловые насосы'] }),
    }));
  });

  it('сохраняет потребление и прямую ссылку на карточку товара', async () => {
    wcProducts = [wcProduct({
      id: 100,
      permalink: 'https://zenair.by/product/test-model/',
      attributes: [
        { slug: 'custom-heat', name: 'Мощность на обогрев, кВт', options: ['3,50'] },
        { slug: 'custom-cool', name: 'Потребление на охлаждение, кВт', options: ['0,82'] },
        { slug: 'custom-heat-use', name: 'Потребление на обогрев, кВт', options: ['0,95'] },
      ],
      meta_data: [{ key: 'model_power_kw', value: '3,20' }],
    })];

    await syncProductsFromWooCommerce();

    expect(rawUpdateProduct).toHaveBeenCalledWith(50, expect.objectContaining({ attributes: expect.objectContaining({
      powerKw: '3,20', powerKwHeat: '3,50', consumptionCoolKw: '0,82', consumptionHeatKw: '0,95',
      productUrl: 'https://zenair.by/product/test-model/',
    }) }));
  });
});
