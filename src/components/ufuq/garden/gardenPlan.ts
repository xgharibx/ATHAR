/**
 * Which flowers stand in today's garden, and where.
 *
 * Each flower follows from the day and its number alone, so nothing has to be
 * saved: the flower planted by your fifth tasbeeh is the same one, in the same
 * place, after a reload, a rotation, on another page or on another phone. A
 * new day is a new garden.
 */
import { bloomTarget, seededRandom } from "@/components/ufuq/garden/gardenMath";
import type { FlowerKind } from "@/components/ufuq/garden/gardenSprites";

export type GardenPlant = {
  id: string;
  /** Planted by today's remembrance, not one of the garden's own. */
  planted: boolean;
  /** Its number among the planted ones (or among the garden's own), from 0. */
  index: number;
  kind: FlowerKind;
  variant: number;
  /** For the small differences between two flowers of one kind. */
  seed: number;
  /** Where it stands: across (0 → 1) and from the horizon (0) to the eye (1). */
  slot: number;
  depth: number;
};

/** Flowers the garden has before any remembrance. */
export const OWN_BLOOMS = bloomTarget(0, 0);
/** The day's first flowers are large and drawn one by one; those after them are the field's (flowerField.ts). */
export const HEROES = 50;

/** The first flower of the day is a rose, and so is the 33rd count's. */
const ROSES = [0, 7, 15, 24, 32, 41, 49];
/** Roses stand together in three bushes (across, depth), each with room of its own; the day's first is in the middle. */
const BUSHES: Array<[number, number]> = [[0.5, 0.42], [0.2, 0.22], [0.82, 0.34], [0.41, 0.74], [0.08, 0.34], [0.73, 0.7], [0.59, 0.16]];
/** The rest grow in drifts of one kind, side by side, in another order each day. */
const DRIFTS: FlowerKind[] = ["daisy", "poppy", "lavender", "tulip", "jasmine"];
const OWN: FlowerKind[] = ["daisy", "lavender", "rose", "daisy", "jasmine", "tulip", "lavender", "daisy", "poppy", "rose", "lavender", "tulip", "jasmine", "daisy"];
const VARIANTS: Record<FlowerKind, number> = { rose: 4, tulip: 4, daisy: 1, lavender: 1, poppy: 1, jasmine: 1 };

export function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The kind that grows around a place today: drifts with soft, slanting edges. */
function driftAt(day: string, slot: number, depth: number, stray: number): FlowerKind {
  const turn = hashText(day) % DRIFTS.length;
  const step = 1 + (hashText(`${day}/drifts`) % (DRIFTS.length - 1));
  const at = Math.min(0.999, Math.max(0, slot + (depth - 0.5) * 0.16 + (stray - 0.5) * 0.12));
  return DRIFTS[(turn + Math.floor(at * DRIFTS.length) * step) % DRIFTS.length];
}

const fraction = (v: number) => v - Math.floor(v);

function plantAt(day: string, planted: boolean, index: number): GardenPlant {
  const id = planted ? `${day}/${index}` : `own/${index}`;
  const seed = hashText(id);
  const rnd = seededRandom(seed);
  const rose = planted ? ROSES.indexOf(index) : -1;
  // Steps that never bunch up or line up, however many there are; the first is in the middle.
  const even = fraction((planted ? 0.5 : 0.07) + index * 0.6180339887);
  const depth = rose >= 0 ? BUSHES[rose][1] : fraction((planted ? 0.42 : 0.15) + index * 0.7548776662);
  const slot = rose === 0 ? 0.5 : (rose > 0 ? BUSHES[rose][0] : even) + (rnd() - 0.5) * 0.03;
  const kind: FlowerKind = rose >= 0 ? "rose" : planted ? driftAt(day, slot, depth, rnd()) : OWN[index % OWN.length];
  return {
    id,
    planted,
    index,
    kind,
    variant: planted && index === 0 ? 0 : Math.floor(rnd() * VARIANTS[kind]),
    seed,
    slot: Math.min(1, Math.max(0, slot)),
    depth,
  };
}

/** Today's flowers: the garden's own, then the planted ones in the order they were planted. */
export function gardenPlants(day: string, planted: number, own: number = OWN_BLOOMS): GardenPlant[] {
  return [
    ...Array.from({ length: Math.max(0, own) }, (_, i) => plantAt(day, false, i)),
    ...Array.from({ length: Math.max(0, planted) }, (_, i) => plantAt(day, true, i)),
  ];
}
