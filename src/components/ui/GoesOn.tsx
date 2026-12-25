import * as React from "react";
import { PresenceContext } from "framer-motion";

/**
 * Round a child of `AnimatePresence`, on a page that is kept alive: when the
 * page is come back to, the child is as it was, and does not make its entrance
 * again. (KeptScreens.tsx says so for the whole page, but each `AnimatePresence`
 * speaks for its own children.)
 */
export function GoesOn({ children }: { children: React.ReactNode }) {
  const presence = React.useContext(PresenceContext);
  const goesOn = React.useMemo(() => presence && { ...presence, keepValuesOnRemount: true }, [presence]);
  return <PresenceContext.Provider value={goesOn}>{children}</PresenceContext.Provider>;
}
