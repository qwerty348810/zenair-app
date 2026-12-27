import type { ReactNode } from 'react';

export type PrintFormat = 'png' | 'pdf';

interface PrintModalProps {
  onSelect: (format: PrintFormat) => void;
  onClose: () => void;
  onConfirmShare?: () => void;
  // Файл уже построен и ждёт отдельного тапа — см. комментарий у
  // buildQuotePngBlob/buildQuotePdfBlob в lib/quoteExport.tsx про user activation.
  ready?: boolean;
  error?: string | null;
  disabled?: boolean;
  // Сам печатный документ (уменьшенной копией, см. DocumentPreview): раньше
  // он рендерился офскрином и менеджер отправлял КП клиенту, ни разу его не
  // увидев. Тот же узел, что снимает PNG-экспорт, — не вторая копия.
  preview?: ReactNode;
}

export function PrintModal({
  onSelect,
  onClose,
  onConfirmShare,
  ready,
  error,
  disabled,
  preview,
}: PrintModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/30 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Печать"
        className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl"
      >
        <h2 className="text-lg font-semibold text-gray-800">Печать КП</h2>

        {preview && <div className="mt-3">{preview}</div>}

        {ready ? (
          <>
            <p className="mt-3 text-sm text-gray-600">Файл готов.</p>
            <button
              type="button"
              onClick={onConfirmShare}
              className="mt-4 w-full rounded bg-brand py-2.5 text-sm font-medium text-white hover:bg-blue-600"
            >
              Отправить
            </button>
          </>
        ) : (
          <>
            <p className="mt-3 text-sm text-gray-600">Проверьте документ и выберите формат файла.</p>
            <div className="mt-4 flex gap-3">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSelect('png')}
                className="flex-1 rounded bg-brand py-2.5 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
              >
                PNG
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSelect('pdf')}
                className="flex-1 rounded bg-brand py-2.5 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-60"
              >
                PDF
              </button>
            </div>
          </>
        )}

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full text-center text-sm text-gray-500 hover:text-gray-700"
        >
          Отмена
        </button>
      </div>
    </div>
  );
}
