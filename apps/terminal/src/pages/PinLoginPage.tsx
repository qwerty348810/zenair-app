import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pinCandidateListResponseSchema, PIN_LENGTH, type PinCandidate } from '@zenair/shared';
import { apiFetch, ApiError } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

interface Props {
  venueId: number;
  venueName: string;
  onUnbind(): void;
}

// Экран «кто вы» — сотрудник выбирает себя из списка (только те, кто уже
// задал себе PIN, см. GET /auth/pin-candidates), а не набирает PIN вслепую
// (см. ARCHITECTURE.md — «Терминал», почему это не поиск владельца по PIN).
export default function PinLoginPage({ venueId, venueName, onUnbind }: Props) {
  const [selected, setSelected] = useState<PinCandidate | null>(null);

  const { data: candidates, isLoading } = useQuery({
    queryKey: ['pin-candidates', venueId],
    queryFn: async (): Promise<PinCandidate[]> => {
      const data = await apiFetch<unknown>(`/auth/pin-candidates?venueId=${venueId}`);
      return pinCandidateListResponseSchema.parse(data);
    },
  });

  if (selected) {
    return <PinPad candidate={selected} onBack={() => setSelected(null)} />;
  }

  return (
    <main className="flex min-h-screen flex-col bg-white px-4 py-8">
      <h1 className="mb-1 text-center text-xl font-semibold text-brand">{venueName}</h1>
      <p className="mb-6 text-center text-sm text-gray-500">Кто вы?</p>

      {isLoading && <p className="text-center text-sm text-gray-500">Загрузка…</p>}
      {candidates?.length === 0 && !isLoading && (
        <p className="mx-auto max-w-xs text-center text-sm text-gray-500">
          Никто ещё не задал себе PIN. Зайдите в основное приложение → «Мой профиль» и задайте PIN там.
        </p>
      )}

      <div className="mx-auto grid w-full max-w-sm grid-cols-2 gap-3">
        {candidates?.map((candidate) => (
          <button
            key={candidate.id}
            type="button"
            onClick={() => setSelected(candidate)}
            className="rounded-lg border border-gray-200 p-4 text-center font-medium text-gray-800 hover:bg-panel"
          >
            {candidate.name || candidate.email}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={onUnbind}
        className="mt-auto pt-8 text-center text-xs text-gray-400 hover:text-gray-600"
      >
        Отвязать терминал от заведения
      </button>
    </main>
  );
}

function PinPad({ candidate, onBack }: { candidate: PinCandidate; onBack: () => void }) {
  const { pinLogin } = useAuth();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (value: string) => {
    setSubmitting(true);
    setError(null);
    try {
      await pinLogin(candidate.id, value);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не удалось войти');
      setPin('');
    } finally {
      setSubmitting(false);
    }
  };

  const press = (digit: string) => {
    if (submitting) return;
    const next = (pin + digit).slice(0, PIN_LENGTH);
    setPin(next);
    if (next.length === PIN_LENGTH) {
      void submit(next);
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-white px-4">
      <p className="mb-1 text-lg font-medium text-gray-900">{candidate.name || candidate.email}</p>
      <button type="button" onClick={onBack} className="mb-6 text-sm text-gray-500 hover:text-brand">
        ← Не я
      </button>

      <div className="mb-6 flex gap-3" aria-label="Введено цифр PIN" aria-live="polite">
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <span key={i} className={`h-3 w-3 rounded-full ${i < pin.length ? 'bg-brand' : 'bg-gray-200'}`} />
        ))}
      </div>

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      <div className="grid grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            onClick={() => press(digit)}
            disabled={submitting}
            aria-label={`Цифра ${digit}`}
            className="h-16 w-16 rounded-full border border-gray-200 text-xl font-medium hover:bg-panel disabled:opacity-50"
          >
            {digit}
          </button>
        ))}
        <div />
        <button
          type="button"
          onClick={() => press('0')}
          disabled={submitting}
          aria-label="Цифра 0"
          className="h-16 w-16 rounded-full border border-gray-200 text-xl font-medium hover:bg-panel disabled:opacity-50"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => setPin((p) => p.slice(0, -1))}
          disabled={submitting}
          aria-label="Стереть цифру"
          className="h-16 w-16 rounded-full text-sm font-medium text-gray-500 hover:bg-panel disabled:opacity-50"
        >
          ⌫
        </button>
      </div>
    </main>
  );
}
