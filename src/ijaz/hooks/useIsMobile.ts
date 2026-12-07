import { useCallback, useSyncExternalStore } from 'react';

/**
 * True when the viewport is narrower than `breakpoint` pixels.
 *
 * Read synchronously from the first render. It used to start as `false` and
 * correct itself after the first paint (a precaution for server rendering,
 * which this app does not do), so every phone first mounted the desktop
 * version of each الإعجاز page — its blur transitions, its larger star
 * fields and its desktop-only endless animations — and then switched.
 */
export function useIsMobile(breakpoint = 768) {
  const query = `(max-width: ${breakpoint - 1}px)`;
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
