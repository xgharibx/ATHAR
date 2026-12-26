/**
 * A lazily loaded component that can be fetched ahead of time. Once its code
 * has arrived (through `preload()` or a first render), it renders at once,
 * with no Suspense pause — so a change made ready in advance (a new design,
 * say) appears whole, in the same frame, instead of in pieces.
 */
import * as React from "react";

export type PreloadableComponent<P extends object> = React.FC<P> & {
  preload: () => Promise<unknown>;
  /** Its code is here: it renders at once. */
  loaded: () => boolean;
};

// (The component's type is found as React.lazy finds it.)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithPreload<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>): PreloadableComponent<React.ComponentProps<T>> {
  type P = React.ComponentProps<T>;
  let loaded: T | null = null;
  let pending: Promise<{ default: T }> | null = null;
  const preload = () =>
    (pending ??= load().then(
      (m) => {
        loaded = m.default;
        return m;
      },
      (e: unknown) => {
        // A failed fetch (offline, a new version) may be tried again later.
        pending = null;
        throw e;
      },
    ));
  const Lazy = React.lazy(preload);
  const Preloadable = ((props: P) => {
    // Chosen once: drawn again later, it is the same component still, and keeps what is in it.
    const [Component] = React.useState(() => (loaded ?? Lazy) as React.ComponentType<P>);
    return React.createElement(Component, props);
  }) as PreloadableComponent<P>;
  Preloadable.preload = preload;
  Preloadable.loaded = () => loaded !== null;
  return Preloadable;
}
