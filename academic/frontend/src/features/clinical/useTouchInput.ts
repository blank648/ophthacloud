import { useSyncExternalStore } from 'react';

const touch = window.matchMedia?.('(hover: none) and (pointer: coarse)');
function subscribe(listener: () => void) {
  touch?.addEventListener('change', listener);
  return () => touch?.removeEventListener('change', listener);
}

export function useTouchInput() {
  return useSyncExternalStore(subscribe, () => touch?.matches ?? false);
}
