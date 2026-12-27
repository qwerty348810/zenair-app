// Звуковой сигнал на новый Job — сгенерированный тон через Web Audio API, а
// не аудиофайл (не тащим бинарник в репозиторий ради одного звука).
// Браузеры блокируют звук без явного жеста пользователя — AudioContext
// создаётся и «разблокируется» по клику на кнопку «Включить звук» на
// диспетчерской доске (см. DispatchBoardPage.tsx), дальнейшие срабатывания
// при опросе списка уже не требуют нового жеста, пока контекст жив.
let ctx: AudioContext | null = null;

export function isSoundSupported(): boolean {
  return typeof AudioContext !== 'undefined';
}

export function unlockSound(): void {
  if (!isSoundSupported()) return;
  if (!ctx) {
    ctx = new AudioContext();
  }
  if (ctx.state === 'suspended') {
    void ctx.resume();
  }
}

export function isSoundUnlocked(): boolean {
  return ctx != null && ctx.state === 'running';
}

export function playNewJobBeep(): void {
  if (!ctx || ctx.state !== 'running') return;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.15, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start();
  oscillator.stop(ctx.currentTime + 0.3);
}
