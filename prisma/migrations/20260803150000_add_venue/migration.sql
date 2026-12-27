-- CreateTable
CREATE TABLE `Venue` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `logoUrl` VARCHAR(191) NULL,
    `phone` VARCHAR(191) NOT NULL,
    `address` VARCHAR(191) NULL,
    `isSyncSource` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Единственное существующее заведение — ZenAir (данные из
-- apps/web/src/lib/companyInfo.ts). Помечаем isSyncSource=true — синк
-- WooCommerce продолжает писать сюда же. @venue_id переиспользуем ниже для
-- бэкофилла Manager/Product/Quote.
INSERT INTO `Venue` (`name`, `phone`, `isSyncSource`) VALUES ('ZenAir', '+375 (29) 855-55-96', true);
SET @venue_id = LAST_INSERT_ID();

-- AlterTable: Manager.venueId (nullable — SUPER_ADMIN/ADMIN не привязаны к заведению)
ALTER TABLE `Manager` ADD COLUMN `venueId` INTEGER NULL;
UPDATE `Manager` SET `venueId` = @venue_id WHERE `role` = 'MANAGER';
ALTER TABLE `Manager` ADD CONSTRAINT `Manager_venueId_fkey` FOREIGN KEY (`venueId`) REFERENCES `Venue`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable: Product.venueId (в два шага — сперва nullable для бэкофилла, затем NOT NULL)
ALTER TABLE `Product` ADD COLUMN `venueId` INTEGER NULL;
UPDATE `Product` SET `venueId` = @venue_id;
ALTER TABLE `Product` MODIFY COLUMN `venueId` INTEGER NOT NULL;
ALTER TABLE `Product` ADD CONSTRAINT `Product_venueId_fkey` FOREIGN KEY (`venueId`) REFERENCES `Venue`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX `Product_venueId_idx` ON `Product`(`venueId`);

-- AlterTable: Quote — снепшот заведения. Бэкофилл текущими значениями ZenAir
-- исторически точен, а не приближение: до Этапа 11 заведение было ровно одно,
-- и эти данные (name/phone) не менялись со времени печати всех старых КП.
ALTER TABLE `Quote` ADD COLUMN `venueName` VARCHAR(191) NULL;
ALTER TABLE `Quote` ADD COLUMN `venueLogoUrl` VARCHAR(191) NULL;
ALTER TABLE `Quote` ADD COLUMN `venuePhone` VARCHAR(191) NULL;
ALTER TABLE `Quote` ADD COLUMN `venueAddress` VARCHAR(191) NULL;
UPDATE `Quote` SET `venueName` = 'ZenAir', `venuePhone` = '+375 (29) 855-55-96';
ALTER TABLE `Quote` MODIFY COLUMN `venueName` VARCHAR(191) NOT NULL;
ALTER TABLE `Quote` MODIFY COLUMN `venuePhone` VARCHAR(191) NOT NULL;
