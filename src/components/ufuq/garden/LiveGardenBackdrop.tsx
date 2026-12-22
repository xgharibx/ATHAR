/**
 * «الحديقة الحيّة»: the drawn garden (GardenEngine) behind every page of
 * «أفق» — palms, cypresses, a blossoming tree, grass and flowers in the wind,
 * that gains new flowers with every tasbeeh — kept in step with the palette,
 * today's growth, the scroll position and the person's finger.
 */
import * as React from "react";
import { useLocation } from "react-router-dom";
import type { GardenMode } from "@/components/ufuq/garden/GardenEngine";
import { createGardenController, type GardenController } from "@/components/ufuq/garden/gardenController";
import { useGardenGrowth } from "@/components/ufuq/garden/useGardenGrowth";
import { coverGarden, isGardenCovered, onGardenCover } from "@/components/ufuq/garden/gardenCover";
import { onGardenTouch } from "@/components/ufuq/garden/gardenTouch";
import { fadeFrozen } from "@/components/ufuq/garden/gardenWatch";
import { useGardenScene } from "@/components/ufuq/garden/useGardenScene";

/**
 * `stage`: drawn behind a full-screen view of its own (the player), with no
 * reading veil; the page's garden rests while it shows.
 */
export function LiveGardenBackdrop({ forcedMode, stage = false }: { forcedMode?: GardenMode; stage?: boolean } = {}) {
  const location = useLocation();
  const hostRef = React.useRef<HTMLDivElement>(null);
  const engineRef = React.useRef<GardenController | null>(null);
  const growth = useGardenGrowth();
  const scene = useGardenScene();
  const { live } = scene;
  // Asked for by name («حديقة الليل»), it is plainly that, at any hour.
  const mode = forcedMode ?? scene.mode;
  const hour = forcedMode ? undefined : scene.hour;

  const initial = React.useRef({ mode, hour, live, stage, ...growth });
  /** Raised to start again on fresh canvases, when the worker froze (gardenWatch.ts). */
  const [restarts, setRestarts] = React.useState(0);

  React.useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // Fresh canvases on every mount: a canvas can be handed to a worker only once.
    const bgCanvas = document.createElement("canvas");
    const canvas = document.createElement("canvas");
    for (const el of [bgCanvas, canvas]) {
      el.className = "u-garden";
      el.setAttribute("aria-hidden", "true");
      host.appendChild(el);
    }
    let frozen = false;
    const clear = () => {
      bgCanvas.remove();
      canvas.remove();
    };
    const size = { w: window.innerWidth, h: window.innerHeight };
    for (const el of [canvas, bgCanvas]) {
      el.style.width = `${size.w}px`;
      el.style.height = `${size.h}px`;
    }
    const engine = createGardenController(
      bgCanvas,
      canvas,
      {
        mode: initial.current.mode,
        hour: initial.current.hour,
        blooms: initial.current.blooms,
        day: initial.current.day,
        palmFruit: initial.current.palmFruit,
        treeFruit: initial.current.treeFruit,
        live: initial.current.live,
      },
      size.w,
      size.h,
      () => {
        frozen = true;
        setRestarts((n) => n + 1);
      },
    );
    if (!engine) {
      clear();
      return;
    }
    engineRef.current = engine;

    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // The on-screen keyboard shrinks the window; the garden stays put.
      if (w === size.w && h < size.h && h > size.h * 0.55) return;
      if (w === size.w && h === size.h) return;
      size.w = w;
      size.h = h;
      for (const el of [canvas, bgCanvas]) {
        el.style.width = `${w}px`;
        el.style.height = `${h}px`;
      }
      engine.resize(w, h);
    };
    engine.setScroll(window.scrollY);

    const isStage = initial.current.stage;
    const resting = () => document.hidden || (!isStage && isGardenCovered());
    const onVisible = () => (resting() ? engine.stop() : engine.start());
    const uncover = isStage ? coverGarden() : null;
    const offCover = isStage ? null : onGardenCover(onVisible);
    if (resting()) engine.stop();
    const onScroll = () => engine.setScroll(window.scrollY);
    const offTouch = onGardenTouch((x, y, v) => engine.touch(x, y, v));
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", onScroll);
      offTouch();
      document.removeEventListener("visibilitychange", onVisible);
      uncover?.();
      offCover?.();
      engine.destroy();
      engineRef.current = null;
      if (frozen) fadeFrozen(bgCanvas, canvas);
      else clear();
    };
  }, [restarts]);

  React.useEffect(() => {
    initial.current = { mode, hour, live, stage: initial.current.stage, ...growth };
    engineRef.current?.setOptions({
      mode,
      hour,
      live,
      blooms: growth.blooms,
      day: growth.day,
      palmFruit: growth.palmFruit,
      treeFruit: growth.treeFruit,
    });
  }, [mode, hour, live, growth]);

  // The garden frames the page: clear sky above, flowers below, and a soft
  // veil across the middle where the reading happens (lighter on «اليوم»).
  if (stage) {
    return (
      <>
        <div ref={hostRef} className="contents" aria-hidden="true" />
        <div className="u-garden-grade" aria-hidden="true" />
      </>
    );
  }
  return (
    <>
      <div ref={hostRef} className="contents" aria-hidden="true" />
      <div className="u-garden-grade" aria-hidden="true" />
      <div className={`u-garden-veil ${location.pathname === "/" ? "is-light" : ""}`} aria-hidden="true" />
    </>
  );
}
