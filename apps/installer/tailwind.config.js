/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Тот же брендинг, что у apps/web/apps/pu (см. PLAN.md) — единый визуальный язык.
        brand: '#3b82f6',
        menu: '#a4c7ff',
        panel: '#e8e8e8',
      },
    },
  },
  plugins: [],
};
