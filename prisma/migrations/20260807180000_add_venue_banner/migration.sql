-- AlterTable: Venue.bannerUrl — необязательный баннер заведения для КП (как logoUrl)
ALTER TABLE `Venue` ADD COLUMN `bannerUrl` VARCHAR(191) NULL;
