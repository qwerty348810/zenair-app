import { useState } from 'react';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { getTerminalBinding, clearTerminalBinding, type TerminalBinding } from './lib/terminalBinding';
import BindPage from './pages/BindPage';
import PinLoginPage from './pages/PinLoginPage';
import DispatchBoardPage from './pages/DispatchBoardPage';

// В отличие от apps/web/apps/pu/apps/installer здесь нет react-router — один
// экран, который переключается по двум независимым состояниям: привязано ли
// устройство к заведению (локально, см. lib/terminalBinding.ts) и
// авторизован ли текущий сотрудник (AuthContext, через PIN). Три состояния,
// три экрана, никакого URL-роутинга между ними не нужно.
function Screen() {
  const { status } = useAuth();
  const [binding, setBindingState] = useState<TerminalBinding | null>(() => getTerminalBinding());

  if (status === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-white">
        <p className="text-gray-500">Загрузка…</p>
      </main>
    );
  }

  if (!binding) {
    return <BindPage onBound={setBindingState} />;
  }

  if (status === 'unauthenticated') {
    return (
      <PinLoginPage
        venueId={binding.venueId}
        venueName={binding.venueName}
        onUnbind={() => {
          clearTerminalBinding();
          setBindingState(null);
        }}
      />
    );
  }

  return <DispatchBoardPage venueName={binding.venueName} />;
}

export default function App() {
  return (
    <AuthProvider>
      <Screen />
    </AuthProvider>
  );
}
