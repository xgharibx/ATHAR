/**
 * The sky's stars alone, for a place that paints its own dark: the miracles'
 * section and the companion's panels. In «أفق» they keep the stars they had.
 */
import * as React from "react";
import { InstantStars } from "@/components/background/InstantStars";
import { useNoorStore } from "@/store/noorStore";
import { skyPalette, type SkyPalette } from "./sky/skyMath";
import "@/styles/livingSky.css";

const LivingSky = React.lazy(() => import("@/components/background/LivingSky"));
const NoorStarfield = React.lazy(() => import("@/components/background/NoorStarfield"));

const DARK: SkyPalette = { ...skyPalette(["dark"], [8, 11, 18], [255, 215, 128]), milky: 0, clouds: 0, glow: 0 };

export function PageStars({ ready, mobile, seed = true, roots }: { ready: boolean; mobile: boolean; /** Stars before the first frame («أفق» only). */ seed?: boolean; roots: () => Array<Element | null | undefined> }) {
  const ufuq = useNoorStore((s) => s.prefs.designMode === "ufuq");
  const reduceMotion = useNoorStore((s) => s.prefs.reduceMotion);
  const [painted, setPainted] = React.useState(false);

  if (!ufuq) {
    return (
      <React.Suspense fallback={null}>
        <LivingSky palette={DARK} whole={false} ready={ready} moving={!reduceMotion} roots={roots} />
      </React.Suspense>
    );
  }
  if (reduceMotion) return null;
  return (
    <>
      {seed ? <InstantStars hidden={painted} /> : null}
      {ready ? (
        <React.Suspense fallback={null}>
          <div style={seed ? { position: "absolute", inset: 0, opacity: painted ? 1 : 0, transition: "opacity 350ms ease-out" } : { position: "absolute", inset: 0 }}>
            <NoorStarfield mobile={mobile} onReady={seed ? setPainted : undefined} />
          </div>
        </React.Suspense>
      ) : null}
    </>
  );
}
