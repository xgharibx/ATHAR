/** What every drawing of the garden follows: day or night, the light of the hour, and whether it may move. */
import * as React from "react";
import { useNoorStore } from "@/store/noorStore";
import { ufuqPaletteNow } from "@/hooks/useApplyTheme";
import { minuteOf, ORDINARY_DAY, readSkyTimes } from "@/lib/skyTimes";
import { gardenHour, hourKey, type HourBlend } from "@/components/ufuq/garden/gardenHours";
import type { SpriteMode } from "@/components/ufuq/garden/gardenSprites";
import { useReread } from "@/hooks/useOnReturn";

function currentMode(): SpriteMode {
  const root = document.documentElement;
  if (root.dataset.design === "ufuq" && root.dataset.ufuqPalette) return root.dataset.ufuqPalette === "night" ? "night" : "day";
  // Just switched to «أفق»: the garden mounts before the palette is put on <html>.
  // Start in the palette it is about to get, or a night switch drew one day sky
  // (with its clouds) for a frame first.
  return ufuqPaletteNow(useNoorStore.getState().prefs.ufuqPalette);
}

function prefersReducedMotion(): boolean {
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

type Scene = { mode: SpriteMode; hour: HourBlend };

function currentScene(): Scene {
  const mode = currentMode();
  const { designMode, ufuqPalette } = useNoorStore.getState().prefs;
  const chosen = designMode === "ufuq" ? ufuqPalette : undefined;
  if (chosen === "dusk" && mode === "night") return { mode, hour: { from: "maghrib", to: "maghrib", t: 0 } };
  return { mode, hour: gardenHour(minuteOf(new Date()), readSkyTimes() ?? ORDINARY_DAY, mode, chosen !== "night") };
}

/** The palette and the hour together, so the garden never sees one without the other. */
export function useGardenScene(): Scene & { live: boolean } {
  const livePref = useNoorStore((s) => s.prefs.gardenLive !== false && !s.prefs.reduceMotion);
  const [systemReduced, setSystemReduced] = React.useState(prefersReducedMotion);
  const [scene, setScene] = useReread<Scene>(currentScene);

  React.useEffect(() => {
    const read = () => {
      const next = currentScene();
      setScene((was) => (was.mode === next.mode && hourKey(was.hour) === hourKey(next.hour) ? was : next));
    };
    read();
    // The palette lives on <html>; follow it, including «الوقت» turning at Maghrib, and dusk giving way to night.
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-ufuq-palette", "data-ufuq-chosen"] });
    // The light passes through the day's hours while the app is open, and on coming back to it.
    const timer = window.setInterval(() => document.hidden || read(), 30_000);
    const onVisible = () => document.hidden || read();
    document.addEventListener("visibilitychange", onVisible);
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const onMotion = () => setSystemReduced(prefersReducedMotion());
    mq?.addEventListener?.("change", onMotion);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      mq?.removeEventListener?.("change", onMotion);
    };
  }, []);

  return { ...scene, live: livePref && !systemReduced };
}
