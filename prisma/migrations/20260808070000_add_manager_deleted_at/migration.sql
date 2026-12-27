-- AlterTable: Manager.deletedAt — третий статус пользователя «Удалён» (см. apps/pu/UsersPage.tsx), помимо active
ALTER TABLE `Manager` ADD COLUMN `deletedAt` DATETIME(3) NULL;
