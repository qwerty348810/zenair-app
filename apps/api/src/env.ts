import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// В деве переменные (DATABASE_URL, JWT-секреты) берём из .env в корне монорепы.
// В проде .env не деплоится (см. .gitignore) — их проставляет панель хостинга
// напрямую в process.env, и dotenv по умолчанию их не перезаписывает.
config({ path: path.resolve(__dirname, '../../../.env') });
