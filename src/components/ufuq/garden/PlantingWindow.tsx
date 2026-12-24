/**
 * A clear window onto today's garden, right above the counter: each dhikr is
 * planted there, in sight, and its flower keeps its place all day.
 */
import * as React from "react";
import { useNoorStore } from "@/store/noorStore";
import { useTodayKey } from "@/hooks/useTodayKey";
import { arNum } from "@/lib/formatNumber";
import { createBedController, type BedController } from "@/components/ufuq/garden/plantingController";
import { coverGarden } from "@/components/ufuq/garden/gardenCover";
import { onGardenTouch } from "@/components/ufuq/garden/gardenTouch";
import { arrive } from "@/components/ufuq/garden/gardenWatch";
import { skyWorthTrying } from "@/components/ufuq/garden/sky/skyTrial";
import { useGardenGrowth } from "@/components/ufuq/garden/useGardenGrowth";
import { useGardenScene } from "@/components/ufuq/garden/useGardenScene";

/** `freeCounts`: counts of «وضع حر», which are not recorded; they send their light and plant nothing. */
export function PlantingWindow({ freeCounts = 0 }: { freeCounts?: number }) {
  const hostRef = React.useRef<HTMLDivElement>(null);
  const bedRef = React.useRef<BedController | null>(null);
  const day = useTodayKey();
  const { mode, hour, live } = useGardenScene();
  const { blooms, planted } = useGardenGrowth();
  const counts = useNoorStore((s) => {
    let sum = 0;
    for (const v of Object.values(s.tasbeehDailyLog[day] ?? {})) sum += Number(v) || 0;
    return sum;
  });

  /** Raised to start again on a fresh canvas, when the worker froze (gardenWatch.ts). */
  const [restarts, setRestarts] = React.useState(0);
  /** What froze, left in its place until the bed that follows it is there. */
  const frozenRef = React.useRef<HTMLCanvasElement[]>([]);
  const latest = React.useRef({ mode, hour, live, day, blooms });
  const sent = React.useRef({ day, counts, freeCounts });

  React.useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // A fresh canvas on every mount: one can be handed to a worker only once.
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    // The chip softens its edges itself; the browser needs a mask.
    host.toggleAttribute("data-soft", skyWorthTrying());
    host.appendChild(canvas);
    let frozen = false;
    const shown = arrive([canvas], frozenRef.current.splice(0));
    let size = { w: host.clientWidth, h: host.clientHeight };
    const bed = createBedController(canvas, latest.current, size.w, size.h, () => {
      frozen = true;
      setRestarts((n) => n + 1);
    }, shown);
    if (!bed) {
      shown();
      canvas.remove();
      return;
    }
    bedRef.current = bed;

    const measure = new ResizeObserver(() => {
      const next = { w: host.clientWidth, h: host.clientHeight };
      if (!next.w || !next.h || (next.w === size.w && next.h === size.h)) return;
      size = next;
      bed.resize(size.w, size.h);
    });
    measure.observe(host);

    // One garden moves at a time: while this one is in sight, the page's rests.
    let inSight = true;
    let uncover: (() => void) | null = null;
    const update = () => {
      const active = inSight && !document.hidden;
      if (active) {
        uncover ??= coverGarden();
        bed.start();
      } else {
        bed.stop();
        uncover?.();
        uncover = null;
      }
    };
    const sight = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
      inSight = entries[entries.length - 1]?.isIntersecting ?? true;
      update();
    });
    sight?.observe(host);
    document.addEventListener("visibilitychange", update);
    update();
    const offTouch = onGardenTouch((x, y, v) => {
      if (!inSight) return;
      const box = host.getBoundingClientRect();
      if (y > box.top - 10 && y < box.bottom + 10) bed.touch(x - box.left, y - box.top, v);
    });
    return () => {
      offTouch();
      measure.disconnect();
      sight?.disconnect();
      document.removeEventListener("visibilitychange", update);
      uncover?.();
      bed.destroy();
      bedRef.current = null;
      shown();
      if (frozen) frozenRef.current = [canvas];
      else canvas.remove();
    };
  }, [restarts]);

  React.useEffect(() => {
    latest.current = { mode, hour, live, day, blooms };
    const bed = bedRef.current;
    const before = sent.current;
    sent.current = { day, counts, freeCounts };
    if (!bed) return;
    const made = day === before.day ? Math.max(0, counts - before.counts) + Math.max(0, freeCounts - before.freeCounts) : 0;
    if (made > 0) bed.dhikr(blooms, made);
    bed.setOptions({ mode, hour, live, day, blooms });
  }, [mode, hour, live, day, blooms, counts, freeCounts]);

  return (
    <div
      ref={hostRef}
      className="u-planting"
      role="img"
      aria-label={planted > 0 ? `حديقة اليوم. عدد الأزهار التي غرسها ذكرك: ${arNum(planted)}` : "حديقة اليوم، تنتظر أول ذكر"}
    />
  );
}
