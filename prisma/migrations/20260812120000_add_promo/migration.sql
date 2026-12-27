-- CreateTable: Акция — режим экрана HomePage (тогл в TopBar) для одного
-- товара со скидкой, привязана к клиенту (как Quote). Заменяет прежнюю
-- Promotion (публичная страница с купоном WooCommerce, миграция
-- 20260810120000_add_promotion — не была задеплоена, удалена вместе с
-- моделью).
CREATE TABLE `Promo` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `managerId` INTEGER NOT NULL,
    `clientId` INTEGER NOT NULL,
    `productId` INTEGER NULL,
    `productSnapshot` JSON NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `discountPercent` INTEGER NOT NULL,
    `priceOriginal` INTEGER NOT NULL,
    `priceDiscounted` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Promo_managerId_idx`(`managerId`),
    INDEX `Promo_clientId_idx`(`clientId`),
    INDEX `Promo_productId_idx`(`productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Promo` ADD CONSTRAINT `Promo_managerId_fkey` FOREIGN KEY (`managerId`) REFERENCES `Manager`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Promo` ADD CONSTRAINT `Promo_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Promo` ADD CONSTRAINT `Promo_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
