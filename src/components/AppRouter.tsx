import * as React from "react";
import { Router } from "react-router-dom";
import { appNavigator, currentMove, listenToMoves } from "@/lib/appHistory";

/** React Router over the app's own history (src/lib/appHistory.ts), which knows what lies beneath each screen. */
export function AppRouter({ basename, children }: { basename?: string; children: React.ReactNode }) {
  const [move, setMove] = React.useState(currentMove);
  React.useLayoutEffect(() => listenToMoves((next) => React.startTransition(() => setMove(next))), []);
  return (
    <Router basename={basename} location={move.location} navigationType={move.action} navigator={appNavigator}>
      {children}
    </Router>
  );
}
