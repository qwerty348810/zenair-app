// Фиксированный тестовый Manager для e2e (apps/web/e2e/login.spec.ts).
// До Этапа 11.1 login.spec.ts сам регистрировал свежего менеджера на каждый
// прогон через POST /auth/register — с удалением публичной регистрации
// (см. PLAN.md, «Этап 11») это больше невозможно, поэтому нужна одна
// постоянная учётка, заводимая заранее этим скриптом (идемпотентно — upsert).
// Запуск: npm run seed:e2e-manager --workspace apps/api
import { prisma } from '../src/prisma';
import { hashPassword } from '../src/auth/password';

export const E2E_MANAGER_EMAIL = 'e2e-manager@example.com';
export const E2E_MANAGER_PASSWORD = 'password123';

async function main() {
  const passwordHash = await hashPassword(E2E_MANAGER_PASSWORD);

  const manager = await prisma.manager.upsert({
    where: { email: E2E_MANAGER_EMAIL },
    update: { passwordHash, role: 'MANAGER' },
    create: { email: E2E_MANAGER_EMAIL, passwordHash, name: 'E2E Менеджер', role: 'MANAGER' },
  });

  console.log(`Готово: e2e-менеджер "${manager.email}" (id=${manager.id})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
