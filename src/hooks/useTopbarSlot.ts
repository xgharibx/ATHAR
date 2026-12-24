import * as React from "react";

const noSubscribe = () => () => {};

/**
 * A place the app's top bar keeps for a section's own buttons (null when it has
 * none). Read on each render: the bar is drawn before the section, and React
 * checks again after it mounts.
 */
export function useTopbarSlot(name: "start" | "tools"): HTMLElement | null {
  return React.useSyncExternalStore(
    noSubscribe,
    () => document.querySelector<HTMLElement>(`[data-app-topbar] [data-topbar-slot="${name}"]`),
    () => null,
  );
}
