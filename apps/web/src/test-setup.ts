// Подключает матчеры jest-dom (toBeInTheDocument и т.п.) к Vitest-овскому expect.
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';

// Черновик КП и «недавние» модели живут в localStorage, поэтому без очистки
// один тест подсовывал бы следующему своё состояние.
afterEach(() => {
  localStorage.clear();
});
