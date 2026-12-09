/**
 * A notice at the top, in the manner of iOS banners: it can be flicked up
 * (or sideways) to dismiss it; otherwise it springs back and closes on its own.
 */
import * as React from "react";
import { ToastBar, toast as hotToast, type Toast } from "react-hot-toast";

const SPRING = "cubic-bezier(0.32, 0.72, 0, 1)";

export function SwipeBanner({ t }: { t: Toast }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const start = React.useRef<{ x: number; y: number; at: number } | null>(null);

  const place = (x: number, y: number, ms = 0) => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = ms ? `transform ${ms}ms ${SPRING}, opacity ${ms}ms ease` : "none";
    el.style.transform = x || y ? `translate3d(${x}px, ${y}px, 0)` : "";
    el.style.opacity = String(Math.max(0.2, 1 - Math.max(Math.abs(x) / 220, -y / 90)));
  };

  return (
    <div
      ref={ref}
      className="athar-banner"
      style={{ touchAction: "none" }}
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY, at: performance.now() };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Already gone.
        }
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s) return;
        const dx = e.clientX - s.x;
        const dy = e.clientY - s.y;
        // Up and sideways move freely; down only stretches a little.
        place(Math.abs(dx) > Math.abs(dy) ? dx : 0, dy < 0 ? dy : dy / 5);
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        if (!s) return;
        const dx = e.clientX - s.x;
        const dy = e.clientY - s.y;
        const ms = Math.max(1, performance.now() - s.at);
        const flick = -dy / ms > 0.4 || Math.abs(dx) / ms > 0.6;
        if (dy < -28 || Math.abs(dx) > 90 || (flick && (dy < -10 || Math.abs(dx) > 20))) {
          place(Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) * 320 : 0, Math.abs(dx) > Math.abs(dy) ? 0 : -140, 220);
          window.setTimeout(() => hotToast.dismiss(t.id), 200);
        } else {
          place(0, 0, 260);
        }
      }}
      onPointerCancel={() => {
        start.current = null;
        place(0, 0, 260);
      }}
    >
      <ToastBar toast={t} />
    </div>
  );
}
