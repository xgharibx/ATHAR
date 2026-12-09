/**
 * A list row with actions behind it, as on iOS: swipe the row sideways and
 * its actions (delete, add to a group…) appear in the space it leaves; let go
 * past half of them, or flick, and it stays open; tap the row or swipe back to
 * close. A vertical scroll is never taken over. The actions are real buttons:
 * reaching one with the keyboard opens the row.
 */
import * as React from "react";
import "@/styles/swipeRow.css";

export type SwipeAction = {
  key: string;
  label: string;
  icon?: React.ReactNode;
  tone?: "danger" | "accent" | "plain";
  onClick: () => void;
};

const ACTION_W = 78;

export function SwipeRow(props: { actions: SwipeAction[]; children: React.ReactNode; className?: string }) {
  const total = props.actions.length * ACTION_W;
  const rowRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const actionsRef = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  const g = React.useRef<{ x: number; y: number; t: number; base: number; axis: "x" | "y" | null; moved: boolean } | null>(null);
  const justDragged = React.useRef(false);

  const sign = () => (rowRef.current && getComputedStyle(rowRef.current).direction === "rtl" ? 1 : -1);
  const show = (offset: number, animate: boolean) => {
    const c = contentRef.current;
    const a = actionsRef.current;
    if (!c || !a) return;
    const o = Math.max(0, Math.min(total * 1.15, offset));
    c.style.transition = animate ? "" : "none";
    a.style.transition = animate ? "" : "none";
    c.style.transform = o ? `translate3d(${sign() * o}px, 0, 0)` : "";
    a.style.width = `${Math.min(o, total * 1.15)}px`;
  };
  React.useEffect(() => show(open ? total : 0, true));

  return (
    <div
      ref={rowRef}
      className={["swipe-row", open ? "is-open" : "", props.className ?? ""].join(" ")}
      onFocus={(e) => {
        if (actionsRef.current?.contains(e.target)) setOpen(true);
      }}
    >
      <div ref={actionsRef} className="swipe-actions">
        {props.actions.map((action) => (
          <button
            key={action.key}
            type="button"
            className={`swipe-action is-${action.tone ?? "plain"}`}
            onClick={() => {
              setOpen(false);
              action.onClick();
            }}
          >
            {action.icon}
            <span>{action.label}</span>
          </button>
        ))}
      </div>
      <div
        ref={contentRef}
        className="swipe-content"
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          g.current = { x: e.clientX, y: e.clientY, t: performance.now(), base: open ? total : 0, axis: null, moved: false };
        }}
        onPointerMove={(e) => {
          const s = g.current;
          if (!s) return;
          const dx = e.clientX - s.x;
          const dy = e.clientY - s.y;
          if (!s.axis) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
            s.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
            if (s.axis === "x") {
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Already gone.
              }
            }
          }
          if (s.axis !== "x") return;
          s.moved = true;
          show(s.base + sign() * dx, false);
        }}
        onPointerUp={(e) => {
          const s = g.current;
          g.current = null;
          if (!s || s.axis !== "x") return;
          const dx = e.clientX - s.x;
          const offset = s.base + sign() * dx;
          const v = (sign() * dx) / Math.max(1, performance.now() - s.t);
          const next = v > 0.5 ? true : v < -0.5 ? false : offset > total / 2;
          justDragged.current = s.moved;
          setOpen(next);
          show(next ? total : 0, true);
        }}
        onPointerCancel={() => {
          g.current = null;
          show(open ? total : 0, true);
        }}
        onClickCapture={(e) => {
          // A swipe is not a tap, and a tap on an open row closes it.
          if (justDragged.current || open) {
            e.preventDefault();
            e.stopPropagation();
            justDragged.current = false;
            if (open) setOpen(false);
          }
        }}
      >
        {props.children}
      </div>
    </div>
  );
}
