/**
 * «لا يوجد اتصال بالإنترنت»: a line of the top bar's own, under its buttons.
 * (It used to lie over them for as long as there was no internet.) The bar
 * grows by the line and closes again, so nothing is ever covered, and where the
 * bar steps aside (focus mode, the short videos) the line goes with it.
 * Its colours: `.net-line` in globals.css.
 */
import * as React from "react";
import { WifiOff, Wifi } from "lucide-react";
import { Expand } from "@/components/ui/Expand";

/** A phone changing from Wi-Fi to mobile data is offline for a moment: that is not worth a line. */
const WAIT_MS = 1200;
/** How long «عاد الاتصال» stays. */
const BACK_MS = 2800;

export function OfflineBanner() {
  const [net, setNet] = React.useState<"on" | "off" | "back">(() => (navigator.onLine ? "on" : "off"));

  React.useEffect(() => {
    let timer = 0;
    const goOffline = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setNet("off"), WAIT_MS);
    };
    const goOnline = () => {
      window.clearTimeout(timer);
      setNet((was) => (was === "off" ? "back" : was));
      timer = window.setTimeout(() => setNet("on"), BACK_MS);
    };
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  return (
    // Always there, so a screen reader hears what comes into it.
    <div role="status" aria-live="polite" aria-atomic="true" dir="rtl">
      <Expand open={net !== "on"}>
        <div className="net-line" data-back={net === "off" ? undefined : ""}>
          {net === "off" ? <WifiOff size={14} aria-hidden="true" /> : <Wifi size={14} aria-hidden="true" />}
          <span>{net === "off" ? "لا يوجد اتصال بالإنترنت — التطبيق يعمل دون اتصال" : "عاد الاتصال بالإنترنت ✓"}</span>
        </div>
      </Expand>
    </div>
  );
}
