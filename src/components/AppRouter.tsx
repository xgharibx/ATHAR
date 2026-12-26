import * as React from "react";
import { Router } from "react-router-dom";
import { appNavigator, currentMove, drawn, listenToMoves, type Move } from "@/lib/appHistory";
import { fetchScreen, screenIsHere } from "@/lib/screens";
import { arrived, followTouches, setOff } from "@/lib/tapped";

/** The last move (null where the app's history is not known: a test's own router). */
export const LastMove = React.createContext<Move | null>(null);

/**
 * React Router over the app's own history (src/lib/appHistory.ts), which knows
 * what lies beneath each screen.
 *
 * A screen comes when it can be drawn whole. Until its code is here the one
 * before stays on the glass, and can still be used: the last thing asked for is
 * what comes. (Not behind a swipe: that has uncovered the next one already.)
 */
export function AppRouter({ basename, children }: { basename?: string; children: React.ReactNode }) {
  const [move, setMove] = React.useState(currentMove);
  React.useLayoutEffect(followTouches, []);
  React.useLayoutEffect(() => {
    let wanted: Move | null = null;
    const stop = listenToMoves((next) => {
      wanted = next;
      setOff(next.way);
      const path = next.location.pathname;
      if (next.way === "still" || screenIsHere(path)) setMove(next);
      else void fetchScreen(path).then(() => {
        // Another one may have been asked for meanwhile.
        if (wanted === next) setMove(next);
      });
    });
    return () => {
      wanted = null;
      stop();
    };
  }, []);
  React.useLayoutEffect(() => {
    drawn(move.location.key);
    arrived();
  }, [move]);
  return (
    <LastMove.Provider value={move}>
      <Router basename={basename} location={move.location} navigationType={move.action} navigator={appNavigator}>
        {children}
      </Router>
    </LastMove.Provider>
  );
}
