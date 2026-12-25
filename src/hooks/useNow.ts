import * as React from "react";
import { useOnReturn } from "@/hooks/useOnReturn";

/** The time, kept current while the page is looked at: every `everyMs`, as the app comes to the front again, and as the page is come back to. */
export function useNow(everyMs = 30_000): Date {
  const [now, setNow] = React.useState(() => new Date());
  useOnReturn(() => setNow(new Date()));
  React.useEffect(() => {
    const tick = () => setNow(new Date());
    const seen = () => {
      if (document.visibilityState === "visible") tick();
    };
    const id = window.setInterval(tick, everyMs);
    document.addEventListener("visibilitychange", seen);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [everyMs]);
  return now;
}
