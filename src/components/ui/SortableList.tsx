/**
 * A list you reorder by dragging, in the manner of iOS: hold the grip (or
 * press and hold anywhere on a row) and the row lifts, follows your finger,
 * and the rows it passes glide out of its way; let go and it settles into its
 * place. Near the top or bottom of the scrolling area the list scrolls along.
 *
 * Moving a row is drawn with transforms only, written straight to the rows
 * while the finger moves (no render per frame), and the new order is handed
 * to `onMove` once the row has landed. The grip is also a button: with a
 * keyboard, the up and down arrows move the row one place, and a polite
 * announcement says where it went.
 */
import * as React from "react";
import { GripVertical } from "lucide-react";
import { arNum } from "@/lib/formatNumber";
import "@/styles/sortable.css";

export type SortableItem = { id: string; title: string; meta?: string };

type Drag = {
  from: number;
  to: number;
  startY: number;
  startScroll: number;
  lastY: number;
  tops: number[];
  heights: number[];
  gap: number;
};

const LONG_PRESS_MS = 320;
const SLOP_PX = 8;
const EDGE_PX = 64;
const SETTLE_MS = 200;

function reducedMotion(): boolean {
  return Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

export function SortableList(props: {
  items: SortableItem[];
  onMove: (from: number, to: number) => void;
  /** The element that scrolls the list (a sheet's body); the page when absent. */
  scroller?: React.RefObject<HTMLElement | null>;
  label: string;
}) {
  const { items, onMove } = props;
  const rowsRef = React.useRef<(HTMLLIElement | null)[]>([]);
  const listRef = React.useRef<HTMLOListElement>(null);
  const dragRef = React.useRef<Drag | null>(null);
  const settlingRef = React.useRef(false);
  const autoRef = React.useRef(0);
  const [dragging, setDragging] = React.useState<number | null>(null);
  const [announce, setAnnounce] = React.useState("");
  const focusAfter = React.useRef<string | null>(null);

  const scrollEl = () => props.scroller?.current ?? document.scrollingElement ?? document.documentElement;

  const paint = React.useCallback(() => {
    const d = dragRef.current;
    if (!d) return;
    const el = scrollEl();
    const min = d.tops[0]! - d.tops[d.from]!;
    const max = d.tops[d.tops.length - 1]! + d.heights[d.heights.length - 1]! - d.heights[d.from]! - d.tops[d.from]!;
    const dy = Math.min(max, Math.max(min, d.lastY - d.startY + (el.scrollTop - d.startScroll)));
    const center = d.tops[d.from]! + d.heights[d.from]! / 2 + dy;
    let to = 0;
    d.tops.forEach((top, k) => {
      if (k !== d.from && top + d.heights[k]! / 2 < center) to += 1;
    });
    d.to = to;
    const shift = d.heights[d.from]! + d.gap;
    rowsRef.current.forEach((row, k) => {
      if (!row) return;
      if (k === d.from) {
        row.style.transform = `translate3d(0, ${dy}px, 0) scale(1.03)`;
        return;
      }
      const offset = d.from < to && k > d.from && k <= to ? -shift : to < d.from && k >= to && k < d.from ? shift : 0;
      row.style.transform = offset ? `translate3d(0, ${offset}px, 0)` : "";
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Near the top or bottom edge, the list scrolls along with the held row. */
  const startAutoScroll = () => {
    const step = () => {
      const d = dragRef.current;
      if (!d) return;
      const el = scrollEl();
      const box = props.scroller?.current?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
      let v = 0;
      if (d.lastY < box.top + EDGE_PX) v = -Math.ceil(((box.top + EDGE_PX - d.lastY) / EDGE_PX) * 14);
      else if (d.lastY > box.bottom - EDGE_PX) v = Math.ceil(((d.lastY - (box.bottom - EDGE_PX)) / EDGE_PX) * 14);
      if (v) {
        el.scrollTop += v;
        paint();
      }
      autoRef.current = requestAnimationFrame(step);
    };
    autoRef.current = requestAnimationFrame(step);
  };

  const preventScroll = React.useCallback((e: TouchEvent) => {
    if (dragRef.current && e.cancelable) e.preventDefault();
  }, []);

  const begin = (index: number, clientY: number) => {
    if (settlingRef.current || dragRef.current) return;
    const rows = rowsRef.current.slice(0, items.length);
    if (rows.some((r) => !r)) return;
    const el = scrollEl();
    const tops = rows.map((r) => r!.getBoundingClientRect().top + el.scrollTop);
    const heights = rows.map((r) => r!.getBoundingClientRect().height);
    const gap = rows.length > 1 ? Math.max(0, tops[1]! - tops[0]! - heights[0]!) : 0;
    dragRef.current = { from: index, to: index, startY: clientY, startScroll: el.scrollTop, lastY: clientY, tops, heights, gap };
    setDragging(index);
    startAutoScroll();
    paint();
  };

  const follow = (clientY: number) => {
    const d = dragRef.current;
    if (!d) return;
    d.lastY = clientY;
    paint();
  };

  const finish = () => {
    const d = dragRef.current;
    if (!d) return;
    cancelAnimationFrame(autoRef.current);
    const { from, to, tops, heights } = d;
    const finalTop = to > from ? tops[to]! + heights[to]! - heights[from]! : tops[to]!;
    const row = rowsRef.current[from];
    if (row) row.style.transform = `translate3d(0, ${finalTop - tops[from]!}px, 0) scale(1)`;
    settlingRef.current = true;
    const land = () => {
      dragRef.current = null;
      setDragging(null);
      if (to !== from) {
        focusAfter.current = items[from]!.id;
        setAnnounce(`نُقل إلى الموضع ${arNum(to + 1)} من ${arNum(items.length)}`);
        onMove(from, to);
      } else {
        clearTransforms();
      }
      settlingRef.current = false;
    };
    if (reducedMotion()) land();
    else window.setTimeout(land, SETTLE_MS);
  };

  const clearTransforms = () => {
    rowsRef.current.forEach((row) => {
      if (!row) return;
      row.classList.add("is-snap");
      row.style.transform = "";
    });
    requestAnimationFrame(() => rowsRef.current.forEach((row) => row?.classList.remove("is-snap")));
  };

  // The new order is drawn in the same frame as the rows lose their offsets,
  // so the moved row does not jump.
  const order = items.map((i) => i.id).join("|");
  React.useLayoutEffect(() => {
    if (dragRef.current) return;
    clearTransforms();
    const id = focusAfter.current;
    focusAfter.current = null;
    if (id) {
      const at = items.findIndex((i) => i.id === id);
      rowsRef.current[at]?.querySelector<HTMLButtonElement>(".sortable-grip")?.focus({ preventScroll: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order]);

  // A row held to drag must not scroll the sheet instead. The listener has to
  // be on the list before the finger lands: one added mid-touch cannot stop
  // the scroll the browser has already chosen.
  React.useEffect(() => {
    const list = listRef.current;
    list?.addEventListener("touchmove", preventScroll, { passive: false });
    return () => {
      list?.removeEventListener("touchmove", preventScroll);
      cancelAnimationFrame(autoRef.current);
    };
  }, [preventScroll]);

  /** One press at a time; kept in a ref so a re-render mid-drag does not lose it. */
  const gestureRef = React.useRef<{ pointerId: number; timer: number; downY: number; started: boolean; target: HTMLElement } | null>(null);

  /** Grip: the drag starts at once. Row: after a press held still. */
  const pointerHandlers = (index: number, immediate: boolean) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || gestureRef.current || settlingRef.current) return;
      if (immediate) {
        // The grip's press is the drag; the row underneath must not also start one.
        e.preventDefault();
        e.stopPropagation();
      }
      const g = { pointerId: e.pointerId, timer: 0, downY: e.clientY, started: false, target: e.currentTarget };
      gestureRef.current = g;
      const start = () => {
        if (gestureRef.current !== g) return;
        g.started = true;
        try {
          g.target.setPointerCapture(g.pointerId);
        } catch {
          // The pointer may already be gone.
        }
        begin(index, g.downY);
      };
      if (immediate) start();
      else g.timer = window.setTimeout(start, LONG_PRESS_MS);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;
      if (!g.started) {
        if (Math.abs(e.clientY - g.downY) > SLOP_PX) {
          window.clearTimeout(g.timer);
          gestureRef.current = null;
        }
        return;
      }
      follow(e.clientY);
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => end(e.pointerId),
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => end(e.pointerId),
    onContextMenu: (e: React.MouseEvent) => {
      if (!immediate) e.preventDefault();
    },
  });

  const end = (pointerId: number) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== pointerId) return;
    window.clearTimeout(g.timer);
    gestureRef.current = null;
    if (g.started) finish();
  };

  const onKey = (index: number) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const to = e.key === "ArrowUp" ? index - 1 : e.key === "ArrowDown" ? index + 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (to < 0 || to >= items.length) return;
    focusAfter.current = items[index]!.id;
    setAnnounce(`نُقل إلى الموضع ${arNum(to + 1)} من ${arNum(items.length)}`);
    onMove(index, to);
  };

  return (
    <>
      <ol ref={listRef} className={`sortable-list${dragging !== null ? " is-dragging" : ""}`} aria-label={props.label}>
        {items.map((item, index) => (
          <li
            key={item.id}
            ref={(el) => {
              rowsRef.current[index] = el;
            }}
            className={`sortable-row${dragging === index ? " is-lifted" : ""}`}
            {...pointerHandlers(index, false)}
          >
            <span className="sortable-index" aria-hidden="true">{arNum(index + 1)}</span>
            <span className="sortable-text">
              <span className="sortable-title">{item.title}</span>
              {item.meta ? <span className="sortable-meta">{item.meta}</span> : null}
            </span>
            <button
              type="button"
              className="sortable-grip"
              aria-label={`نقل: ${item.title.slice(0, 40)}، الموضع ${arNum(index + 1)} من ${arNum(items.length)}. استعمل السهمين للأعلى والأسفل`}
              onKeyDown={onKey(index)}
              {...pointerHandlers(index, true)}
            >
              <GripVertical size={20} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      <div className="sr-only" aria-live="polite">{announce}</div>
    </>
  );
}
