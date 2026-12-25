/**
 * The palm, the pomegranate and the cypresses, as models (gardenModels.ts),
 * moved by the wind: the palm's trunk bends, each part of its crown answers the
 * gust by itself, the dates swing under it, and the rest lean from the root.
 */
import type { Picture } from "@/components/ufuq/garden/canvasKit";
import type { Pen } from "@/components/ufuq/garden/pen";
import { drawPart, lightModel, type LitModel, type ModelLight, type Models } from "@/components/ufuq/garden/gardenModels";

/** The model of the palm: how tall it is, and where its crown springs from (tools/garden-models/palm.mjs). */
const PALM = { tall: 330, lean: 0.14 };
const POMEGRANATE = 250;
const CYPRESS = 380;

/** From the farthest to the nearest: each part of the crown, which way it leans out, and how loosely it hangs. */
const CROWN: Array<[name: string, side: number, loose: number]> = [
  ["backTop", 0.2, 0.7], ["backLeft", -1, 0.9], ["backRight", 1, 0.9], ["dry", 0, 0.5], ["trunk", 0, 0],
  ["left", -1, 1], ["right", 1, 1], ["leftLow", -0.8, 1.15], ["rightLow", 0.8, 1.15], ["top", 0.1, 0.75],
  ["frontLeft", -0.6, 1.1], ["frontRight", 0.6, 1.1], ["dates0", -0.3, 1.5], ["dates2", 0.3, 1.5], ["dates1", 0, 1.6], ["front", 0, 1.1],
];

export type LitGrove = { palm: LitModel<Picture>; pomegranate: LitModel<Picture>; cypress: LitModel<Picture> };
type Sway = { s: number; v: number };
export type GrovePlace = { palmX: number; palmY: number; palmH: number; treeX: number; treeY: number; treeH: number; cypress: Array<{ x: number; y: number; h: number; flip: boolean }> };

/** Every tree under this light. What it returns is whole once the jobs are done. */
export function lightGrove(models: Models, light: ModelLight): { grove: LitGrove; jobs: Array<() => void> } {
  const palm = lightModel(models.palm, light);
  const pomegranate = lightModel(models.pomegranate, light);
  const cypress = lightModel(models.cypress, light);
  return { grove: { palm: palm.lit, pomegranate: pomegranate.lit, cypress: cypress.lit }, jobs: [...palm.jobs, ...pomegranate.jobs, ...cypress.jobs] };
}

/** From calm air to a gust: how far the wind has everything lean, all but a moment in fifty. */
export const LEANS = [-0.3, 0.2, 0.7, 1.2];

export class Grove {
  private readonly crown: Sway[];
  private readonly trunk: Sway;
  private readonly tree: Sway;
  private readonly tall: [Sway, Sway];

  /** `lean`: as it stands at one moment of the wind, for a picture of it. */
  constructor(lean = 0) {
    const sway = () => ({ s: lean, v: 0 });
    this.crown = CROWN.map(sway);
    this.trunk = sway();
    this.tree = sway();
    this.tall = [sway(), sway()];
  }

  /** Trees are heavy: the gust that crosses the grass moves them late and slowly. */
  step(dt: number, t: number, at: GrovePlace, wind: (x: number, z: number) => number) {
    const pull = (sway: Sway, force: number, stiff: number, drag: number) => {
      sway.v += ((force - sway.s) * stiff - sway.v * drag) * dt;
      sway.s += sway.v * dt;
    };
    pull(this.trunk, wind(at.palmX, 0.1), 5, 1.7);
    pull(this.tree, wind(at.treeX, 0.1), 9, 2.2);
    at.cypress.forEach((c, i) => pull(this.tall[i], wind(c.x, 0.1), 7 + i, 1.9));
    const k = at.palmH / PALM.tall;
    CROWN.forEach(([, side, loose], i) => {
      if (!loose) return;
      pull(this.crown[i], wind(at.palmX + (46 + side * 90) * k, 0.08 + i * 0.012) + 0.12 * Math.sin(t * 1.25 + i * 1.7), 14 - loose * 3, 1.9);
    });
  }

  drawCypresses(g: Pen, lit: LitGrove, at: GrovePlace) {
    at.cypress.forEach((c, i) => {
      g.save();
      g.translate(c.x, c.y);
      g.transform(c.flip ? -1 : 1, 0, -this.tall[i].s * 0.03, 1, 0, 0);
      drawPart(g, lit.cypress, "tree", c.h / CYPRESS);
      g.restore();
    });
  }

  drawTree(g: Pen, t: number, lit: LitGrove, at: GrovePlace, fruit: boolean) {
    const k = at.treeH / POMEGRANATE;
    g.save();
    g.translate(at.treeX, at.treeY);
    g.transform(1, 0, -(this.tree.s * 0.026 + Math.sin(t * 2.1) * 0.003), 1, 0, 0);
    drawPart(g, lit.pomegranate, "tree", k);
    if (fruit) drawPart(g, lit.pomegranate, "fruit", k);
    g.restore();
  }

  drawPalm(g: Pen, t: number, lit: LitGrove, at: GrovePlace, dates: boolean) {
    const k = at.palmH / PALM.tall;
    const bend = (this.trunk.s * 5) / at.palmH;
    const topX = PALM.lean * at.palmH;
    CROWN.forEach(([name, side, loose], i) => {
      if (name.startsWith("dates") && !dates) return;
      g.save();
      g.translate(at.palmX, at.palmY);
      if (!loose) {
        g.transform(1, 0, -bend, 1, 0, 0);
        drawPart(g, lit.palm, name, k);
      } else {
        // Turned about the heart of the crown, which goes where the trunk takes it.
        const { s } = this.crown[i];
        g.translate(topX + bend * at.palmH, -at.palmH);
        g.rotate(s * 0.062 * loose + Math.sin(t * (2.3 + loose) + i * 2.1) * 0.0045);
        g.transform(1, side * s * 0.03, 0, 1, 0, 0);
        g.translate(-topX, at.palmH);
        drawPart(g, lit.palm, name, k);
      }
      g.restore();
    });
  }
}
