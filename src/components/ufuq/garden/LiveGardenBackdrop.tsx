/**
 * «الحديقة الحيّة»: the drawn garden (GardenEngine) behind every page of
 * «أفق» — palms, cypresses, a blossoming tree, grass and flowers in the wind,
 * that gains new flowers with every tasbeeh — kept in step with the palette,
 * today's growth and the person's finger. It stands still while the page scrolls.
 */
import * as React from "react";
import { useLocation } from "react-router-dom";
import { COVER_SECONDS, type GardenMode } from "@/components/ufuq/garden/GardenEngine";
import { createGardenController, type GardenController } from "@/components/ufuq/garden/gardenController";
import { useGardenGrowth } from "@/components/ufuq/garden/useGardenGrowth";
import { coverGarden, isGardenCovered, onGardenCover } from "@/components/ufuq/garden/gardenCover";
import { onGardenTouch } from "@/components/ufuq/garden/gardenTouch";
import { nearestHour, plainHour } from "@/components/ufuq/garden/gardenHours";
import { sceneLight } from "@/components/ufuq/garden/gardenLight";
import { moonLit } from "@/components/ufuq/garden/gardenSky";
import { arrive } from "@/components/ufuq/garden/gardenWatch";
import { OpenSky } from "@/components/ufuq/garden/sky/OpenSky";
import { skyWorthTrying } from "@/components/ufuq/garden/sky/skyTrial";
import { cardsOf } from "@/components/ufuq/ufuqNav";
import { useGardenScene } from "@/components/ufuq/garden/useGardenScene";
import { onPageMoving } from "@/lib/pageMoving";

/** Only «اليوم» opens onto the top of the sky. On every other page the Moon and the sun stand this far above their place, off the screen, and no word is read off them. */
const ABOVE = 211;
/** Scrolled this far, words come over the Moon, and it goes out. */
const AWAY = 24;
/** So long the garden leaves the chip to a page that is opening. */
const OPENING_MS = 450;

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
  const lightNow = () => sceneLight(hour ?? plainHour(mode), moonLit(new Date()));
  const above = stage || location.pathname === "/" ? 0 : ABOVE;

  // The page's own colours follow the hour, and its cards let the garden through.
  const cards = stage ? null : cardsOf(location.pathname);
  const nearest = nearestHour(hour ?? plainHour(mode));
  React.useLayoutEffect(() => {
    if (stage) return;
    const { dataset } = document.documentElement;
    dataset.ufuqHour = nearest;
    if (cards) dataset.ufuqCards = "clear";
    else delete dataset.ufuqCards;
    if (cards === "reading") dataset.ufuqReading = "";
    else delete dataset.ufuqReading;
  }, [stage, nearest, cards]);
  React.useLayoutEffect(() => {
    if (stage) return;
    const { dataset } = document.documentElement;
    return () => {
      delete dataset.ufuqHour;
      delete dataset.ufuqCards;
      delete dataset.ufuqReading;
    };
  }, [stage]);

  /** The graphics chip draws the sky; the garden draws it only where the chip cannot. */
  const skyRef = React.useRef<OpenSky | null>(null);

  // While the page moves under a finger, and while another one opens, both stand still and the chip is the page's alone.
  const still = React.useRef({ moving: false, opening: false });
  const hold = React.useCallback((why: Partial<typeof still.current>) => {
    const { moving, opening } = Object.assign(still.current, why);
    skyRef.current?.setHeld(moving || opening);
    engineRef.current?.setHeld(moving || opening);
  }, []);
  React.useEffect(() => onPageMoving((moving) => hold({ moving })), [hold]);
  const opened = React.useRef(location.pathname);
  React.useEffect(() => {
    if (opened.current === location.pathname) return;
    opened.current = location.pathname;
    hold({ opening: true });
    const timer = window.setTimeout(() => hold({ opening: false }), OPENING_MS);
    return () => window.clearTimeout(timer);
  }, [location.pathname, hold]);
  const [openSky, setOpenSky] = React.useState(skyWorthTrying);

  const initial = React.useRef({ mode, hour, live, stage, openSky, above, light: lightNow, ...growth });
  /** Raised to start again on fresh canvases, when the worker froze (gardenWatch.ts). */
  const [restarts, setRestarts] = React.useState(0);
  /** What froze, left in its place until the garden that follows it is there. */
  const frozenRef = React.useRef<HTMLCanvasElement[]>([]);

  React.useEffect(() => {
    const host = hostRef.current;
    if (!host || !initial.current.openSky) return;
    const { light, live, above, stage: isStage } = initial.current;
    const sky = new OpenSky(host, { light: light(), live, above, date: new Date(), onGone: () => setOpenSky(false) }, window.innerWidth, window.innerHeight);
    skyRef.current = sky;
    const onVisible = () => sky.setResting(document.hidden || (!isStage && isGardenCovered()));
    const onScroll = () => sky.setAway(!isStage && window.scrollY > AWAY);
    const offCover = isStage ? null : onGardenCover(onVisible);
    onVisible();
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      offCover?.();
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisible);
      sky.destroy();
      skyRef.current = null;
    };
  }, []);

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
    const shown = arrive([bgCanvas, canvas], frozenRef.current.splice(0));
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
        openSky: initial.current.openSky,
        live: initial.current.live,
      },
      size.w,
      size.h,
      {
        frozen: () => {
          frozen = true;
          setRestarts((n) => n + 1);
        },
        shown,
        // The old garden covers the new one for a moment before it fades: so does the sky.
        turned: (seconds) => skyRef.current?.turn(initial.current.light(), seconds, seconds && COVER_SECONDS),
      },
    );
    if (!engine) {
      shown();
      clear();
      return;
    }
    engineRef.current = engine;
    // The garden that froze may have been on its way to another light.
    if (restarts) skyRef.current?.turn(initial.current.light(), 0);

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
      skyRef.current?.resize(w, h);
    };

    const isStage = initial.current.stage;
    const resting = () => document.hidden || (!isStage && isGardenCovered());
    const onVisible = () => (resting() ? engine.stop() : engine.start());
    const uncover = isStage ? coverGarden() : null;
    const offCover = isStage ? null : onGardenCover(onVisible);
    if (resting()) engine.stop();
    const offTouch = onGardenTouch((x, y, v) => engine.touch(x, y, v));
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("resize", resize);
      offTouch();
      document.removeEventListener("visibilitychange", onVisible);
      uncover?.();
      offCover?.();
      engine.destroy();
      engineRef.current = null;
      shown();
      if (frozen) frozenRef.current = [bgCanvas, canvas];
      else clear();
    };
  }, [restarts]);

  React.useEffect(() => {
    initial.current = { mode, hour, live, stage: initial.current.stage, openSky, above, light: lightNow, ...growth };
    skyRef.current?.setLive(live);
    skyRef.current?.setAbove(above);
    engineRef.current?.setOptions({
      mode,
      hour,
      live,
      openSky,
      blooms: growth.blooms,
      day: growth.day,
      palmFruit: growth.palmFruit,
      treeFruit: growth.treeFruit,
    });
  }, [mode, hour, live, growth, openSky, above]); // eslint-disable-line react-hooks/exhaustive-deps -- lightNow follows from the mode and the hour

  // The garden frames the page: clear sky above, flowers below, and a soft
  // veil across the middle where the reading happens (lighter where the cards are clear).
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
      <div className={`u-garden-veil ${cards ? "is-light" : ""}`} aria-hidden="true" />
    </>
  );
}
