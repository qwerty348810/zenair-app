-- Склейка повторных обращений одного человека: нормализованный телефон
-- (только цифры, последние 9 — белорусский номер без кода страны).
ALTER TABLE `Customer` ADD COLUMN `phoneKey` VARCHAR(16) NULL;

-- Существующие записи получают ключ сразу, иначе старые клиенты не
-- склеились бы с новыми обращениями. MySQL 8 (проверено на проде).
UPDATE `Customer` SET `phoneKey` = RIGHT(REGEXP_REPLACE(`phone`, '[^0-9]', ''), 9);

CREATE INDEX `Customer_phoneKey_idx` ON `Customer`(`phoneKey`);
