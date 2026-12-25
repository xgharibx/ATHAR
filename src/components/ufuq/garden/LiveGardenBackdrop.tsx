/**
 * «الحديقة الحيّة»: the drawn garden behind every page of «أفق» — palms,
 * cypresses, a blossoming tree, grass and flowers in the wind, that gains new
 * flowers with every tasbeeh — kept in step with the palette, today's growth and
 * the person's finger. The graphics chip draws it together with the sky
 * (sky/OpenSky.ts, chip/ChipGarden.ts), and it goes on moving while the page scrolls.
 */
import * as React from "react";
import { useLocation } from "react-router-dom";
import type { GardenMode, GardenOptions } from "@/components/ufuq/garden/GardenEngine";
import { ChipGarden } from "@/components/ufuq/garden/chip/ChipGarden";
import type { ShadeLook } from "@/components/ufuq/garden/chip/Shade";
import { hex, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { paintShop } from "@/components/ufuq/garden/paintShop";
import { createGardenController, type GardenController } from "@/components/ufuq/garden/gardenController";
import { useGardenGlance } from "@/components/ufuq/garden/useGardenGlance";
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
import { Resting } from "@/lib/resting";

/** Only «اليوم» opens onto the top of the sky. On every other page the Moon and the sun stand this far above their place, off the screen, and no word is read off them. */
const ABOVE = 211;
/** Scrolled this far, words come over the Moon, and it goes out. */
const AWAY = 24;

/** The page's own colour (--bg in ufuq.css, and in the classic theme «حديقة الليل»), which the veil is made of. */
const PAGE: Record<GardenMode, Rgb> = { day: hex("#dbe9f7"), night: hex("#010207") };

/** Takes up the window's size, and says whether it has changed. The on-screen keyboard shrinks the window; the garden stays put. */
function grown(size: { w: number; h: number }): boolean {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w === size.w && ((h < size.h && h > size.h * 0.55) || h === size.h)) return false;
  Object.assign(size, { w, h });
  return true;
}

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

  /**
   * The graphics chip draws all of it, sky and garden, in one picture. Where it cannot, or no longer can, the browser
   * draws the garden and a sky of its own.
   */
  const [onChip, setOnChip] = React.useState(skyWorthTrying);
  const skyRef = React.useRef<OpenSky | null>(null);
  const chipRef = React.useRef<ChipGarden | null>(null);

  // Behind clear cards a day garden has nothing over it at all; at night it is a little deeper where people read.
  const clearDay = Boolean(cards) && mode === "day";
  const shade: ShadeLook = {
    night: mode === "night",
    page: PAGE[mode],
    veil: stage || clearDay ? 0 : cards ? 0.14 : 0.66,
    side: stage || clearDay || !cards ? 0 : document.dir === "ltr" ? -1 : 1,
  };
  const initial = React.useRef({ mode, hour, live, stage, onChip, above, light: lightNow, shade, ...growth });
  const optionsNow = (): GardenOptions => {
    const { mode, hour, blooms, day, palmFruit, treeFruit, orchard, live } = initial.current;
    return { mode, hour, blooms, day, palmFruit, treeFruit, orchard, live };
  };
  /** The garden stands before the sky. Only «اليوم» has words on it that have nothing behind them. */
  const [there, setThere] = React.useState(false);
  useGardenGlance({ on: clearDay && location.pathname === "/", there, apart: !onChip }, { hour: hour ?? plainHour(mode), orchard: growth.orchard, dates: growth.palmFruit, fruit: growth.treeFruit, live });
  /** Raised to start again on fresh canvases, when the worker froze (gardenWatch.ts). */
  const [restarts, setRestarts] = React.useState(0);
  /** What froze, left in its place until the garden that follows it is there. */
  const frozenRef = React.useRef<HTMLCanvasElement[]>([]);

  /** With its page out of sight the garden rests, and goes on when that is come back to: it is not sown and lit anew each time. */
  const [restingSky] = React.useState(() => new Resting<{ sky: OpenSky; chip: ChipGarden | null; size: { w: number; h: number } }>(({ sky }) => sky.destroy()));
  const [restingGarden] = React.useState(() => new Resting<{ engine: GardenController; canvases: HTMLCanvasElement[]; size: { w: number; h: number }; restarts: number }>(({ engine, canvases }) => {
    engine.destroy();
    for (const el of canvases) el.remove();
  }));

  React.useEffect(() => {
    const host = hostRef.current;
    if (!host || !initial.current.onChip) return;
    const { light, live, above, stage: isStage } = initial.current;
    const rested = restingSky.take();
    const size = rested?.size ?? { w: window.innerWidth, h: window.innerHeight };
    if (rested) chipRef.current = rested.chip;
    const sky: OpenSky = rested?.sky ?? new OpenSky(host, {
      light: light(), live, above, date: new Date(),
      onGone: () => setOnChip(false),
      front: (chip) => {
        // The hour may have turned while the chip was being asked for.
        sky.turn(initial.current.light(), 0);
        return (chipRef.current = new ChipGarden(chip, optionsNow(), initial.current.shade, paintShop(), {
        turned: (seconds) => sky.turn(initial.current.light(), seconds),
        unfit: () => sky.unfit(),
        ask: () => sky.ask(),
        come: () => setThere(true),
        }));
      },
    }, size.w, size.h);
    skyRef.current = sky;
    const resize = () => { if (grown(size)) sky.resize(size.w, size.h); };
    const onVisible = () => sky.setResting(document.hidden || (!isStage && isGardenCovered()));
    const onScroll = () => sky.setAway(!isStage && window.scrollY > AWAY);
    const uncover = isStage ? coverGarden() : null;
    const offCover = isStage ? null : onGardenCover(onVisible);
    const offTouch = onGardenTouch((x, y, v) => chipRef.current?.touch(x, y, v));
    if (rested) resize();
    onVisible();
    onScroll();
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisible);
      offTouch();
      offCover?.();
      uncover?.();
      sky.setResting(true);
      restingSky.put({ sky, chip: chipRef.current, size });
      skyRef.current = chipRef.current = null;
    };
  }, [restingSky]);

  React.useEffect(() => {
    const host = hostRef.current;
    const goesOn = restingGarden.take((rested) => !onChip && rested.restarts === restarts);
    if (!host || onChip) return;
    // Fresh canvases for every new garden: a canvas can be handed to a worker only once.
    const [bgCanvas, canvas] = goesOn?.canvases ?? [document.createElement("canvas"), document.createElement("canvas")];
    if (!goesOn) {
      for (const el of [bgCanvas!, canvas!]) {
        el.className = "u-garden";
        el.setAttribute("aria-hidden", "true");
        host.appendChild(el);
      }
    }
    const canvases = [bgCanvas!, canvas!];
    let frozen = false;
    const shown = goesOn ? () => undefined : arrive(canvases, frozenRef.current.splice(0));
    const clear = () => canvases.forEach((el) => el.remove());
    const size = goesOn?.size ?? { w: window.innerWidth, h: window.innerHeight };
    const fit = () => {
      for (const el of canvases) {
        el.style.width = `${size.w}px`;
        el.style.height = `${size.h}px`;
      }
    };
    if (!goesOn) fit();
    const engine = goesOn?.engine ?? createGardenController(bgCanvas!, canvas!, optionsNow(), size.w, size.h, {
      frozen: () => {
        frozen = true;
        setRestarts((n) => n + 1);
      },
      shown: () => {
        shown();
        setThere(true);
      },
    });
    if (!engine) {
      shown();
      clear();
      return;
    }
    engineRef.current = engine;

    const resize = () => {
      if (!grown(size)) return;
      fit();
      engine.resize(size.w, size.h);
    };
    const isStage = initial.current.stage;
    const resting = () => document.hidden || (!isStage && isGardenCovered());
    const onVisible = () => (resting() ? engine.stop() : engine.start());
    const uncover = isStage ? coverGarden() : null;
    const offCover = isStage ? null : onGardenCover(onVisible);
    if (goesOn) {
      resize();
      onVisible();
    } else if (resting()) engine.stop();
    const offTouch = onGardenTouch((x, y, v) => engine.touch(x, y, v));
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("resize", resize);
      offTouch();
      document.removeEventListener("visibilitychange", onVisible);
      uncover?.();
      offCover?.();
      engineRef.current = null;
      shown();
      if (frozen) {
        engine.destroy();
        frozenRef.current = canvases;
        return;
      }
      engine.stop();
      restingGarden.put({ engine, canvases, size, restarts });
    };
  }, [restarts, onChip, restingGarden]); // eslint-disable-line react-hooks/exhaustive-deps -- optionsNow reads what is current

  React.useEffect(() => {
    initial.current = { mode, hour, live, stage: initial.current.stage, onChip, above, light: lightNow, shade, ...growth };
    chipRef.current?.setShade(shade);
    skyRef.current?.setLive(live);
    skyRef.current?.setAbove(above);
    chipRef.current?.setOptions(optionsNow());
    engineRef.current?.setOptions(optionsNow());
  }, [mode, hour, live, growth, onChip, above, cards]); // eslint-disable-line react-hooks/exhaustive-deps -- the light and the shade follow from these

  // The garden frames the page: clear sky above, flowers below, and a soft veil across the middle where the reading
  // happens (lighter where the cards are clear). The chip lays them over its own picture (chip/Shade.ts).
  return (
    <>
      <div ref={hostRef} className="contents" aria-hidden="true" />
      {onChip ? null : <div className="u-garden-grade" aria-hidden="true" />}
      {onChip || stage || clearDay ? null : <div className={`u-garden-veil ${cards ? "is-light" : ""}`} aria-hidden="true" />}
    </>
  );
}
