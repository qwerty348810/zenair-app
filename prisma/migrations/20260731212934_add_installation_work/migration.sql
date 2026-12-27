-- CreateTable
CREATE TABLE `InstallationWork` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `defaultPrice` DOUBLE NOT NULL,
    `isBase` BOOLEAN NOT NULL DEFAULT false,
    `sortOrder` INTEGER NOT NULL,

    UNIQUE INDEX `InstallationWork_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

