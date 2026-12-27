-- AlterTable: Manager.active — деактивация без удаления (см. PLAN.md, Этап 11.3)
ALTER TABLE `Manager` ADD COLUMN `active` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: Product.wcId — nullable для копий каталога при создании нового
-- заведения (см. PLAN.md — «гибрид с копированием шаблона»). Существующий
-- unique-индекс на wcId не трогаем — MySQL допускает несколько NULL в
-- unique-индексе, конфликтов с реальными синкнутыми товарами не будет.
ALTER TABLE `Product` MODIFY COLUMN `wcId` INTEGER NULL;
