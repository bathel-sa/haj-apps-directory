import { DestroyRef, inject } from '@angular/core';

/** Keeps the screen from turning off while the page that calls this is open */
export function keepScreenOn(): void {
  let lock: WakeLockSentinel | null = null;
  let isAsking = false;
  let isClosed = false;
  const ask = async () => {
    if (isAsking || document.hidden || lock?.released === false) return;
    isAsking = true;
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      // Safari allows it only after a touch, so the next one asks again; old browsers do not have it
    }
    isAsking = false;
    if (isClosed) lock?.release();
  };
  ask();
  // The browser lets go of it when the reader looks at another app
  document.addEventListener('visibilitychange', ask);
  document.addEventListener('pointerup', ask);
  inject(DestroyRef).onDestroy(() => {
    isClosed = true;
    document.removeEventListener('visibilitychange', ask);
    document.removeEventListener('pointerup', ask);
    lock?.release();
  });
}
