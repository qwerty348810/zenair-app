-- AlterTable: Customer.notes — внутренняя заметка менеджера, не выводится в печатном КП
ALTER TABLE `Customer` ADD COLUMN `notes` VARCHAR(191) NULL;
