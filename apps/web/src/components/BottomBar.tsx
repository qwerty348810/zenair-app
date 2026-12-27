interface BottomBarProps {
  // Необязательный — в режиме КП «Сброс» переехал в шапку панели «Заказчик»
  // (см. HomePage.tsx/SidePanel.tsx), тут остаётся только для режима «Акция»,
  // у которого своей панели «Заказчик» нет.
  onReset?: () => void;
  // Необязательный — во вкладке «Конструктор» печатать нечего, кнопки нет.
  onPrint?: () => void;
  onExit: () => void;
}

export function ResetIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
    </svg>
  );
}

function PrintIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="25"
      height="25"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="6 9 6 2 18 2 18 9" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

// Плоские второстепенные иконки без фона — не должны спорить за внимание
// с «Печать» (единственный акцентный элемент бара). text-gray-500 (не -400)
// ради контраста AA, та же причина, что в Этапе 8 (см. PROGRESS.md).
const sideButtonClass =
  'flex flex-col items-center gap-0.5 px-3 py-2 text-gray-500 hover:text-gray-700';

// grid-cols-3 (не flex justify-between) — «Печать» должна остаться по
// центру и тогда, когда слева нет «Сброса» (режим КП, см. onReset выше);
// с justify-between и всего 2 кнопками FAB уехала бы к левому краю.
// Полоса фона (footer) — на всю ширину, сама grid-строка — в колонке
// max-w-md, как в TopBar/CompanyHeader (см. комментарий в TopBar.tsx) —
// «Сброс»/«Выход» держатся у краёв карточки контента, а не у краёв широкого
// десктопного окна.
export function BottomBar({ onReset, onPrint, onExit }: BottomBarProps) {
  return (
    <footer className="border-t border-gray-200 bg-white px-4 pb-3 pt-2">
      <div className="mx-auto grid max-w-md grid-cols-3 items-center">
        <div className="flex justify-start">
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              aria-label="Сброс"
              title="Сброс"
              className={sideButtonClass}
            >
              <ResetIcon />
              <span className="text-[11px] leading-none">Сброс</span>
            </button>
          )}
        </div>

        {/* Приподнятая круглая FAB-кнопка — единственный явно акцентный элемент
            бара, референс — центральная кнопка навбаров с выступом над линией. */}
        <div className="flex justify-center">
          {onPrint && (
          <button
            type="button"
            onClick={onPrint}
            aria-label="Печать"
            title="Печать"
            // h-14/w-14 (56px) × 1.15 ≈ 64px — h-16/w-16, ближайший шаг шкалы Tailwind.
            className="flex h-16 w-16 shrink-0 -translate-y-3 items-center justify-center rounded-full bg-brand text-white shadow-lg hover:bg-blue-600"
          >
            <PrintIcon />
          </button>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onExit}
            aria-label="Выход"
            title="Выход"
            className={sideButtonClass}
          >
            <LogoutIcon />
            <span className="text-[11px] leading-none">Выход</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
