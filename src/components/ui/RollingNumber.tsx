/**
 * A count whose digits roll into place, like an odometer: each digit is a
 * strip of 0–9 that slides (a transform, so the compositor draws it). A
 * screen reader hears the plain number. The number gives a small pop as it
 * changes.
 */
import * as React from "react";
import "@/styles/rollingNumber.css";
import { DUR_QUICK, SPRING } from "@/lib/motion";
import { useDigits } from "@/components/ui/Num";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

export function RollingNumber({ value, className }: { value: number; className?: string }) {
  const n = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  const digits = String(n).split("");
  const write = useDigits();
  const ref = React.useRef<HTMLSpanElement>(null);
  const prev = React.useRef(n);
  React.useEffect(() => {
    if (prev.current === n) return;
    prev.current = n;
    const el = ref.current;
    if (!el?.animate || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    el.animate([{ transform: "scale(1)" }, { transform: "scale(1.06)" }, { transform: "scale(1)" }], { duration: DUR_QUICK, easing: SPRING });
  }, [n]);
  return (
    <span ref={ref} className={["rolling-number", className ?? ""].join(" ")} aria-live="polite" aria-atomic="true">
      <span className="sr-only">{n}</span>
      <span aria-hidden="true" className="rolling-digits" dir="ltr">
        {digits.map((d, i) => (
          // Keyed from the right, so the units stay the same strip as the number grows.
          <span key={digits.length - i} className="rolling-digit">
            <span className="rolling-strip" style={{ transform: `translate3d(0, ${-Number(d) * 10}%, 0)` }}>
              {DIGITS.map((x) => <span key={x}>{write(x)}</span>)}
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}
