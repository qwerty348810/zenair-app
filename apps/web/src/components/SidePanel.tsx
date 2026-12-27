import type { ReactNode } from 'react';

interface SidePanelProps {
  side: 'left' | 'right';
  title: string;
  open: boolean;
  onClose: () => void;
  // Доп. кнопка в шапке рядом с заголовком/крестиком — сейчас только «Сброс»
  // у панели «Заказчик» (см. HomePage.tsx). Слева/справа от заголовка не
  // задаём тут — порядок целиком решает разметка шапки ниже, привязанная
  // к side (см. комментарий там же).
  headerExtra?: ReactNode;
  children?: ReactNode;
}

// Открытие/закрытие — чистый CSS-transition (translate + opacity), без
// JS-таймеров на отложенный размонтаж. Раньше был вариант с setTimeout,
// державшим DOM смонтированным ещё TRANSITION_MS после закрытия (иначе
// browser не успевает анимировать переход в исчезающий узел) — но реальный
// (не фейковый) таймер иногда переживал конец теста и стрелял уже в
// следующем, ломая его состояние (подтверждено эмпирически). Здесь оболочка
// (фон/рамка панели/шапка) смонтирована всегда, role="dialog"/aria-modal
// переключаются синхронно с open — по ним getByRole('dialog', …) в тестах
// находит/не находит панель без задержек, а CSS-анимация играет независимо.
// children — НЕ всегда: если это же держать смонтированным и для закрытой
// панели (даже за aria-hidden — getByRole его уважает, но getByText/
// getByLabelText внутри children — нет), содержимое одной панели тихо
// дублирует/конфликтует с другой (например, «+»/«−» за каждую позицию
// монтажных работ в InstallationPanel против «+» у товара, или «Имя
// заказчика» в ClientPanel против одноимённого поля в режиме «Акция») —
// поймано именно на этом при разработке. Поэтому контент рендерим только
// пока панель открыта; при закрытии он пропадает мгновенно, а не в момент
// когда доиграет анимация — на глаз это не режет, панель к этому моменту
// уже уезжает за экран.
export function SidePanel({ side, title, open, onClose, headerExtra, children }: SidePanelProps) {
  const hiddenTranslate = side === 'left' ? '-translate-x-full' : 'translate-x-full';

  return (
    <div
      className={`fixed inset-0 z-20 flex transition-opacity duration-200 ${open ? '' : 'pointer-events-none opacity-0'}`}
      aria-hidden={open ? undefined : true}
    >
      <div className="flex-1 bg-black/30" onClick={onClose} aria-hidden="true" />
      <div
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        aria-label={title}
        className={`flex w-72 max-w-[85vw] flex-col bg-white p-4 shadow-xl transition-transform duration-200 ease-out ${
          side === 'left' ? 'order-first' : ''
        } ${open ? 'translate-x-0' : hiddenTranslate}`}
      >
        {/* side="right" (панель «Заказчик»): крестик слева — ближе к центру
            экрана/подложке, откуда логично закрывать, а не к правому краю
            экрана. side="left" (панель «Монтаж»): крестик справа, по той же
            логике. Порядок элементов в DOM разный для каждой стороны, а не
            один и тот же порядок с CSS-разворотом — так рядом с крестиком
            остаётся место под headerExtra без путаницы, с какой он стороны. */}
        {side === 'right' ? (
          <div className="mb-4 flex items-center justify-between gap-2">
            <button type="button" onClick={onClose} aria-label="Закрыть" className="shrink-0 text-gray-500 hover:text-gray-800">
              ✕
            </button>
            <h2 className="flex-1 truncate text-center text-base font-semibold text-gray-800">{title}</h2>
            {headerExtra}
          </div>
        ) : (
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-gray-800">{title}</h2>
            <div className="flex shrink-0 items-center gap-2">
              {headerExtra}
              <button type="button" onClick={onClose} aria-label="Закрыть" className="text-gray-500 hover:text-gray-800">
                ✕
              </button>
            </div>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto text-sm text-gray-500">{open && children}</div>
      </div>
    </div>
  );
}
