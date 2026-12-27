import type { AnalyticsResponse, AnalyticsTopEntry, JobStatus } from '@zenair/shared';

// Ordinal-безопасный участок последовательной синей рампы (см. dataviz —
// «ordinal ramp», самый светлый шаг не темнее step250) для трёх «живых»
// стадий Job — глубже цвет, ближе к завершению. DONE/CANCELLED — не часть
// прогресса, а зарезервированные статус-цвета (good/critical), не из
// категориальной палитры и не переиспользуются нигде больше в интерфейсе.
const STATUS_COLORS: Record<JobStatus, string> = {
  ASSIGNED: '#86b6ef',
  EN_ROUTE: '#3987e5',
  ON_SITE: '#1c5cab',
  DONE: '#0ca30c',
  CANCELLED: '#d03b3b',
};

const STATUS_LABELS: Record<JobStatus, string> = {
  ASSIGNED: 'Назначено',
  EN_ROUTE: 'В пути',
  ON_SITE: 'На месте',
  DONE: 'Завершено',
  CANCELLED: 'Отменено',
};

// Порядок статусов фиксирован (не по алфавиту/числу) — читается как путь
// заявки слева направо, с отменой последней отдельной строкой.
const STATUS_ORDER: JobStatus[] = ['ASSIGNED', 'EN_ROUTE', 'ON_SITE', 'DONE', 'CANCELLED'];

function formatDate(iso: string): string {
  const [, month, day] = iso.split('-');
  return `${day}.${month}`;
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-gray-200 p-4">
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-gray-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-gray-400">{hint}</p>}
    </div>
  );
}

// Столбики КП по дням — тонкие бары на общей базовой линии, скруглённые
// края, нативный <title> как лёгкий hover-тултип (полноценный курсор+
// подсказка — оверинжиниринг для внутреннего инструмента такого масштаба).
// Ось X не подписана на каждый день (30 подписей подряд нечитаемы) — только
// диапазон дат подписью снизу, конкретная дата — в тултипе по бару.
function DailyTrendChart({ daily }: { daily: AnalyticsResponse['quotes']['daily'] }) {
  const width = 600;
  const height = 96;
  const gap = 2;
  const barWidth = (width - gap * (daily.length - 1)) / daily.length;
  const max = Math.max(1, ...daily.map((d) => d.quoteCount));

  return (
    <div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-24 w-full min-w-[480px]" role="img" aria-label="КП по дням за последние 30 дней">
          {daily.map((d, i) => {
            const barHeight = Math.max((d.quoteCount / max) * (height - 4), d.quoteCount > 0 ? 3 : 1);
            const x = i * (barWidth + gap);
            const y = height - barHeight;
            return (
              <rect key={d.date} x={x} y={y} width={barWidth} height={barHeight} rx={1} fill="#3b82f6">
                <title>{`${formatDate(d.date)}: ${d.quoteCount} КП, ${round(d.quoteTotal)} BYN`}</title>
              </rect>
            );
          })}
        </svg>
      </div>
      {daily.length > 0 && (
        <p className="mt-1 text-xs text-gray-400">
          {formatDate(daily[0].date)} — {formatDate(daily[daily.length - 1].date)}
        </p>
      )}
    </div>
  );
}

// Разбивка Job по статусам — горизонтальные бары, длина = доля от суммы
// всех статусов. Цвет никогда не единственный носитель смысла — подпись и
// число всегда рядом текстом (relief-правило для статус-цветов с низким
// контрастом, см. dataviz/palette.md).
function StatusBreakdown({ byStatus }: { byStatus: AnalyticsResponse['jobs']['byStatus'] }) {
  const total = STATUS_ORDER.reduce((sum, s) => sum + byStatus[s], 0);

  return (
    <div className="space-y-2">
      {STATUS_ORDER.map((status) => {
        const count = byStatus[status];
        const pct = total > 0 ? (count / total) * 100 : 0;
        return (
          <div key={status} className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-xs text-gray-600">{STATUS_LABELS[status]}</span>
            <div className="h-3 flex-1 overflow-hidden rounded bg-gray-100">
              <div className="h-full rounded" style={{ width: `${pct}%`, backgroundColor: STATUS_COLORS[status] }} />
            </div>
            <span className="w-8 shrink-0 text-right text-xs font-medium text-gray-700">{count}</span>
          </div>
        );
      })}
      {total === 0 && <p className="text-sm text-gray-400">Нет заявок за период</p>}
    </div>
  );
}

// Топ-N горизонтальным бар-листом — сравнение величины, один цвет (bar-
// chart-магнитуда — sequential/один hue, см. dataviz/choosing-a-form.md),
// длина бара кодирует count, total (если есть) — текстом справа.
function TopList({ entries, emptyLabel, valueUnit }: { entries: AnalyticsTopEntry[]; emptyLabel: string; valueUnit?: string }) {
  if (entries.length === 0) {
    return <p className="text-sm text-gray-400">{emptyLabel}</p>;
  }
  const max = Math.max(...entries.map((e) => e.count));

  return (
    <div className="space-y-2">
      {entries.map((entry) => (
        <div key={entry.label} className="flex items-center gap-2">
          <span className="w-28 shrink-0 truncate text-xs text-gray-600" title={entry.label}>
            {entry.label}
          </span>
          <div className="h-3 flex-1 overflow-hidden rounded bg-gray-100">
            <div className="h-full rounded bg-brand" style={{ width: `${(entry.count / max) * 100}%` }} />
          </div>
          <span className="w-24 shrink-0 text-right text-xs font-medium text-gray-700">
            {entry.count}
            {valueUnit ?? ''}
            {entry.total != null && <span className="text-gray-400"> · {round(entry.total)} BYN</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

export function AnalyticsDashboard({ data }: { data: AnalyticsResponse }) {
  return (
    <div className="max-w-4xl space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatTile label={`КП за ${data.periodDays} дн.`} value={String(data.quotes.count)} />
        <StatTile label="Сумма КП" value={`${round(data.quotes.total)} BYN`} />
        <StatTile label="Средний чек" value={`${round(data.quotes.averageCheck)} BYN`} />
        <StatTile label="Конверсия КП → заявка" value={`${round(data.conversion.rate)}%`} hint={`${data.conversion.jobCount} из ${data.conversion.quoteCount}`} />
        <StatTile label="Просрочено заявок" value={String(data.jobs.overdueCount)} hint="статус не завершён, время прошло" />
        <StatTile label="Доля отмен" value={`${round(data.jobs.cancelledRate)}%`} />
      </div>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-gray-800">КП по дням</h3>
        <DailyTrendChart daily={data.quotes.daily} />
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-gray-800">Заявки на монтаж по статусам</h3>
        <StatusBreakdown byStatus={data.jobs.byStatus} />
      </section>

      {data.topVenues.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-gray-800">Топ заведений</h3>
          <TopList entries={data.topVenues} emptyLabel="Нет данных" />
        </section>
      )}

      <div className="grid gap-6 sm:grid-cols-2">
        <section>
          <h3 className="mb-2 text-sm font-semibold text-gray-800">Топ менеджеров</h3>
          <TopList entries={data.topManagers} emptyLabel="Нет данных" />
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-gray-800">Топ монтажников (завершено)</h3>
          <TopList entries={data.topInstallers} emptyLabel="Нет данных" />
        </section>
      </div>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-gray-800">Топ моделей кондиционеров</h3>
        <TopList entries={data.topProducts} emptyLabel="Нет данных" valueUnit=" шт." />
      </section>
    </div>
  );
}
