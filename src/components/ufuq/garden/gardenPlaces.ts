/** Where the large things of the garden stand on a screen of this size: the same for every way of drawing it. */
import { groundOf } from "@/components/ufuq/garden/gardenMath";
import type { GrovePlace } from "@/components/ufuq/garden/grove";
import type { MeadowLayout } from "@/components/ufuq/garden/meadow";

export type GardenPlaces = {
  groundY: number;
  /** From the feet of the hills to the bottom of the screen. */
  groundH: number;
  palmH: number;
  treeH: number;
  grove: GrovePlace;
};

export function gardenPlaces(w: number, h: number): GardenPlaces {
  const groundY = groundOf(h);
  const palmH = Math.min(330, h * 0.4);
  const treeH = Math.min(250, h * 0.28);
  const phone = w < 700;
  const ch = Math.min(380, h * 0.44);
  return {
    groundY,
    groundH: h - groundY,
    palmH,
    treeH,
    grove: {
      palmX: w * (phone ? 0.055 : 0.08), palmY: groundY + 24, palmH: Math.min(385, h * 0.445),
      treeX: w * (phone ? 0.885 : 0.74), treeY: groundY + 14, treeH: treeH * (phone ? 0.94 : 1),
      cypress: [{ x: w * (phone ? 0.985 : 0.9), y: groundY + 14, h: ch, flip: false }, { x: w * (phone ? 0.86 : 0.965), y: groundY + 8, h: ch * 0.78, flip: true }],
    },
  };
}

/** The meadow fills the ground from the hills to the eye. */
export function gardenMeadow(w: number, h: number): MeadowLayout {
  const { groundY, groundH } = gardenPlaces(w, h);
  const size = groundH / 168;
  return {
    w,
    horizon: groundY,
    bottom: h + 24,
    rows: 16,
    spread: 1.35,
    blade: [9 * size, 64 * size],
    bladeWidth: [1.1, 4.6],
    count: [270, 100],
    plantY: [groundY + groundH * 0.1, groundY + groundH * 0.6],
    plantScale: [0.62 * size, 1.16 * size],
    margin: 14,
    tails: true,
  };
}
