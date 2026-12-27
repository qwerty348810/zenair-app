-- Публичная ссылка на КП: /q/:token вместо отправки картинки.
ALTER TABLE `Quote` ADD COLUMN `publicToken` VARCHAR(32) NULL;

-- Уже выданным КП токен тоже нужен, иначе поделиться ссылкой можно было бы
-- только на КП, созданные после выката. UUID() в MySQL уникален сам по себе,
-- дубликатов при вставке уникального индекса ниже не будет.
UPDATE `Quote` SET `publicToken` = REPLACE(UUID(), '-', '') WHERE `publicToken` IS NULL;

CREATE UNIQUE INDEX `Quote_publicToken_key` ON `Quote`(`publicToken`);
