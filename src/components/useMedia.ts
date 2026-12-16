import { useSyncExternalStore } from 'react';

/** Live result of a CSS media query (re-renders only when it flips). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Phone held sideways: the table switches to a two-column layout. */
export const LANDSCAPE_PHONE = '(orientation: landscape) and (max-height: 540px)';
