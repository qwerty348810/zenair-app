// Создаёт/обновляет учётку супер-админа в обход публичной /register —
// логин "admin" и короткий пароль не проходят обычную Zod-валидацию,
// поэтому единственный способ завести такой аккаунт — этот скрипт.
// Запуск: npm run seed:admin --workspace apps/api
// Пароль обязателен: ADMIN_PASSWORD=что-то-длинное npm run seed:admin --workspace apps/api
import { ADMIN_LOGIN } from '@zenair/shared';
import { prisma } from '../src/prisma';
import { hashPassword } from '../src/auth/password';

async function main() {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    throw new Error(
      'ADMIN_PASSWORD не задан. Запуск: ADMIN_PASSWORD=<надёжный пароль> npm run seed:admin --workspace apps/api',
    );
  }
  const passwordHash = await hashPassword(password);

  const admin = await prisma.manager.upsert({
    where: { email: ADMIN_LOGIN },
    update: { passwordHash, role: 'SUPER_ADMIN' },
    create: { email: ADMIN_LOGIN, passwordHash, name: 'Супер-админ', role: 'SUPER_ADMIN' },
  });

  console.log(`Готово: супер-админ "${admin.email}" (id=${admin.id}, role=${admin.role})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
