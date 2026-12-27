-- AlterTable: Role.INSTALLER (см. ARCHITECTURE.md — "Модель Job")
ALTER TABLE `Manager` MODIFY COLUMN `role` ENUM('CLIENT', 'INSTALLER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN') NOT NULL DEFAULT 'MANAGER';

-- CreateTable
CREATE TABLE `Job` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `venueId` INTEGER NOT NULL,
    `quoteId` INTEGER NOT NULL,
    `installerId` INTEGER NOT NULL,
    `status` ENUM('ASSIGNED', 'EN_ROUTE', 'ON_SITE', 'DONE', 'CANCELLED') NOT NULL DEFAULT 'ASSIGNED',
    `scheduledAt` DATETIME(3) NULL,
    `notes` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Job_quoteId_key`(`quoteId`),
    INDEX `Job_venueId_idx`(`venueId`),
    INDEX `Job_installerId_idx`(`installerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Job` ADD CONSTRAINT `Job_venueId_fkey` FOREIGN KEY (`venueId`) REFERENCES `Venue`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Job` ADD CONSTRAINT `Job_quoteId_fkey` FOREIGN KEY (`quoteId`) REFERENCES `Quote`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Job` ADD CONSTRAINT `Job_installerId_fkey` FOREIGN KEY (`installerId`) REFERENCES `Manager`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
