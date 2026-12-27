-- AlterTable
ALTER TABLE `Manager` ADD COLUMN `role` ENUM('CLIENT', 'MANAGER', 'ADMIN', 'SUPER_ADMIN') NOT NULL DEFAULT 'MANAGER';

-- Существующий спецлогин 'admin' (см. ADMIN_LOGIN в packages/shared) получает
-- SUPER_ADMIN явно — остальные Manager остаются на дефолтной роли MANAGER.
UPDATE `Manager` SET `role` = 'SUPER_ADMIN' WHERE `email` = 'admin';

-- RenameTable
-- Client -> Customer: роль CLIENT (новая, Manager.role) иначе конфликтовала бы
-- по имени с моделью/аксессором prisma.client при чтении кода.
RENAME TABLE `Client` TO `Customer`;
