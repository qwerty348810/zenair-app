-- AlterTable: Job.photoUrl — необязательное фото подтверждения монтажа (apps/installer/apps/terminal)
ALTER TABLE `Job` ADD COLUMN `photoUrl` VARCHAR(191) NULL;
