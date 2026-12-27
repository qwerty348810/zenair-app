import fs from 'node:fs';
import { createApp } from './app';

// PORT может быть числом (dev, обычный TCP-порт) или путём к unix-сокету
// (прод на хостинге с подключением через "Сокет-файл") — Node сам понимает
// разницу по типу аргумента в listen().
const listenTarget = process.env.PORT ?? 3001;
const app = createApp();

const isSocketPath = typeof listenTarget === 'string' && Number.isNaN(Number(listenTarget));

if (isSocketPath) {
  // Старый файл сокета от предыдущего запуска мешает новому listen() (EADDRINUSE).
  if (fs.existsSync(listenTarget)) {
    fs.unlinkSync(listenTarget);
  }
  app.listen(listenTarget, () => {
    // nginx подключается к сокету от другого системного пользователя —
    // без этого он получает "Permission denied" даже когда сокет уже создан.
    fs.chmodSync(listenTarget, 0o666);
    console.log(`[api] listening on socket ${listenTarget}`);
  });
} else {
  const port = Number(listenTarget);
  app.listen(port, () => {
    console.log(`[api] listening on http://localhost:${port}`);
  });
}
