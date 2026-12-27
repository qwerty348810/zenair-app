// Заполняет каталог 8 моделями вручную, пока не готов синк с WooCommerce
// (нужны ключи ck_/cs_, см. PROGRESS.md). Как только синк заработает, эти строки
// станут дублировать реальные (у них нет настоящего wcId) — тогда их удалить.
// Запуск: npm run seed:products --workspace apps/api
import type { ProductAttributes } from '@zenair/shared';
import { prisma } from '../src/prisma';

interface SeedProduct {
  wcId: number;
  sku: string;
  name: string;
  brand: string;
  series: string;
  price: number;
  attributes: ProductAttributes;
}

const products: SeedProduct[] = [
  {
    wcId: 9001,
    sku: 'GWH09YE-S6DBA2A',
    name: 'Gree Amber Prestige GWH09YE-S6DBA2A',
    brand: 'Gree',
    series: 'Amber Prestige',
    price: 1350,
    attributes: {
      area: 'до-25',
      noiseInner: '21',
      inverter: true,
      minTemp: '-15',
      wifi: true,
      classEnergy: 'A+++',
      typeSystem: 'Сплит-система',
      powerKw: '2.50 (0.50 ~ 3.25)',
    },
  },
  {
    wcId: 9002,
    sku: 'GWH12YE-S6DBA2A',
    name: 'Gree Amber Prestige GWH12YE-S6DBA2A',
    brand: 'Gree',
    series: 'Amber Prestige',
    price: 1520,
    attributes: {
      area: '25-35',
      noiseInner: '23',
      inverter: true,
      minTemp: '-15',
      wifi: true,
      classEnergy: 'A+++',
      typeSystem: 'Сплит-система',
      powerKw: '3.50 (1.00 ~ 4.20)',
    },
  },
  {
    wcId: 9003,
    sku: 'GWH18YE-S6DBA2A',
    name: 'Gree Amber Prestige GWH18YE-S6DBA2A',
    brand: 'Gree',
    series: 'Amber Prestige',
    price: 1980,
    attributes: {
      area: '35-50',
      noiseInner: '26',
      inverter: true,
      minTemp: '-15',
      wifi: true,
      classEnergy: 'A++',
      typeSystem: 'Сплит-система',
      powerKw: '5.30 (1.50 ~ 6.20)',
    },
  },
  {
    wcId: 9004,
    sku: 'GWH09AAB-K3DNA1D',
    name: 'Gree Lyra GWH09AAB-K3DNA1D',
    brand: 'Gree',
    series: 'Lyra',
    price: 1150,
    attributes: {
      area: 'до-25',
      noiseInner: '22',
      inverter: true,
      minTemp: '-20',
      wifi: false,
      classEnergy: 'A++',
      typeSystem: 'Сплит-система',
      powerKw: '2.60 (0.90 ~ 3.20)',
    },
  },
  {
    wcId: 9005,
    sku: 'GWH12AAB-K3DNA1D',
    name: 'Gree Lyra GWH12AAB-K3DNA1D',
    brand: 'Gree',
    series: 'Lyra',
    price: 1290,
    attributes: {
      area: '25-35',
      noiseInner: '24',
      inverter: true,
      minTemp: '-20',
      wifi: false,
      classEnergy: 'A++',
      typeSystem: 'Сплит-система',
      powerKw: '3.50 (1.00 ~ 4.00)',
    },
  },
  {
    wcId: 9006,
    sku: 'TAC-09CHSD/XA71',
    name: 'TCL X-Fresh TAC-09CHSD/XA71',
    brand: 'TCL',
    series: 'X-Fresh',
    price: 1080,
    attributes: {
      area: 'до-25',
      noiseInner: '20',
      inverter: true,
      minTemp: '-15',
      wifi: true,
      classEnergy: 'A+++',
      typeSystem: 'Сплит-система',
      powerKw: '2.60 (0.70 ~ 3.20)',
    },
  },
  {
    wcId: 9007,
    sku: 'TAC-12CHSD/XA71',
    name: 'TCL X-Fresh TAC-12CHSD/XA71',
    brand: 'TCL',
    series: 'X-Fresh',
    price: 1220,
    attributes: {
      area: '25-35',
      noiseInner: '22',
      inverter: true,
      minTemp: '-15',
      wifi: true,
      classEnergy: 'A+++',
      typeSystem: 'Сплит-система',
      powerKw: '3.50 (1.00 ~ 4.10)',
    },
  },
  {
    wcId: 9008,
    sku: 'AS25S2SF1FA-WHITE',
    name: 'Haier Flexis AS25S2SF1FA',
    brand: 'Haier',
    series: 'Flexis',
    price: 1400,
    attributes: {
      area: 'до-25',
      noiseInner: '21',
      inverter: true,
      minTemp: '-20',
      wifi: true,
      classEnergy: 'A+++',
      typeSystem: 'Сплит-система',
      powerKw: '2.60 (0.60 ~ 3.30)',
    },
  },
];

async function main() {
  for (const product of products) {
    const saved = await prisma.product.upsert({
      where: { wcId: product.wcId },
      update: { ...product, active: true },
      create: { ...product, active: true },
    });
    console.log(`OK: ${saved.brand} / ${saved.series} / ${saved.name} (id=${saved.id})`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
