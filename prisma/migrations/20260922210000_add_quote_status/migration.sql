-- Судьба выданного КП: открыл ли клиент ссылку, согласился ли (см.
-- QuoteStatus в schema.prisma). Все уже выданные КП остаются в SENT —
-- узнать задним числом, смотрел ли их клиент, всё равно неоткуда.
ALTER TABLE `Quote`
  ADD COLUMN `status` ENUM('SENT', 'VIEWED', 'ACCEPTED', 'DECLINED') NOT NULL DEFAULT 'SENT',
  ADD COLUMN `viewedAt` DATETIME(3) NULL,
  ADD COLUMN `decidedAt` DATETIME(3) NULL,
  ADD COLUMN `declineReason` VARCHAR(191) NULL;
