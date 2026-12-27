-- AlterTable: Manager.pin — вход с общего устройства (apps/terminal, см. ARCHITECTURE.md)
ALTER TABLE `Manager` ADD COLUMN `pin` VARCHAR(191) NULL;
