import * as React from "react";
import { Router } from "react-router-dom";
import { appNavigator, currentMove, listenToMoves } from "@/lib/appHistory";

/** The places that can still be come back to (null where the app's history is not known: a test's own router). */
export const LivePlaces = React.createContext<ReadonlySet<string> | null>(null);

/** React Router over the app's own history (src/lib/appHistory.ts), which knows what lies beneath each screen. */
export function AppRouter({ basename, children }: { basename?: string; children: React.ReactNode }) {
  const [move, setMove] = React.useState(currentMove);
  React.useLayoutEffect(() => listenToMoves((next) => React.startTransition(() => setMove(next))), []);
  return (
    <LivePlaces.Provider value={move.live}>
      <Router basename={basename} location={move.location} navigationType={move.action} navigator={appNavigator}>
        {children}
      </Router>
    </LivePlaces.Provider>
  );
}
