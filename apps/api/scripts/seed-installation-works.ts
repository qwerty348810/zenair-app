// Заполняет справочник монтажных работ дефолтами из PLAN.md ("Дефолты
// монтажных работ"). Идемпотентно — upsert по code, можно гонять повторно.
// Запуск: npm run seed:installation-works --workspace apps/api
import { prisma } from '../src/prisma';

interface SeedWork {
  code: string;
  title: string;
  defaultPrice: number;
  isBase?: boolean;
  sortOrder: number;
}

const works: SeedWork[] = [
  { code: 'install_base', title: 'Монтаж оборудования', defaultPrice: 450, isBase: true, sortOrder: 0 },
  { code: 'wall_chase', title: 'Штробление стен', defaultPrice: 80, sortOrder: 1 },
  { code: 'lines_install', title: 'Монтаж коммуникаций', defaultPrice: 760, sortOrder: 2 },
  { code: 'drain_pump', title: 'Монтаж дренажного насоса', defaultPrice: 280, sortOrder: 3 },
  { code: 'canopy_install', title: 'Установка козырька', defaultPrice: 305, sortOrder: 4 },
  { code: 'basket_install', title: 'Установка корзины', defaultPrice: 311, sortOrder: 5 },
  { code: 'bracket_install', title: 'Монтаж кронштейна', defaultPrice: 316, sortOrder: 6 },
  { code: 'system_dismantle', title: 'Демонтаж сплит-системы', defaultPrice: 338, sortOrder: 7 },
  { code: 'indoor_dismantle', title: 'Демонтаж внутреннего блока', defaultPrice: 344, sortOrder: 8 },
  { code: 'outdoor_dismantle', title: 'Демонтаж наружного блока', defaultPrice: 349, sortOrder: 9 },
];

async function main() {
  for (const work of works) {
    const data = { title: work.title, defaultPrice: work.defaultPrice, isBase: work.isBase ?? false, sortOrder: work.sortOrder };
    const saved = await prisma.installationWork.upsert({
      where: { code: work.code },
      update: data,
      create: { code: work.code, ...data },
    });
    console.log(`OK: ${saved.title} (code=${saved.code}, id=${saved.id})`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
