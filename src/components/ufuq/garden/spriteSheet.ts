/**
 * Many small images on one sheet. A phone's graphics chip draws hundreds of
 * pieces of one image as quickly as one; changing from image to image, as a
 * garden of separate flowers does, is what costs it time.
 */
import { context2d, newCanvas, type AnyCanvas } from "@/components/ufuq/garden/canvasKit";
import type { Pen } from "@/components/ufuq/garden/pen";
import type { Sprite } from "@/components/ufuq/garden/gardenSprites";

/** A sprite that may lie on a sheet: `at` is its corner there, in pixels. */
export type SheetSprite = Sprite & { at?: { x: number; y: number; w: number; h: number } };

export function drawSheetSprite(g: Pen, s: SheetSprite, x: number, y: number, w: number, h: number) {
  if (s.at) g.drawImage(s.canvas, s.at.x, s.at.y, s.at.w, s.at.h, x, y, w, h);
  else g.drawImage(s.canvas, x, y, w, h);
}

const SIDE = 2048;
const GAP = 2;

/**
 * Lay these sprites on one sheet and return them as pieces of it, in the same
 * order. null when they do not fit, or there is no canvas: keep them as they are.
 */
export function packSheet(sprites: SheetSprite[]): SheetSprite[] | null {
  const size = (s: SheetSprite) => (s.at ? { w: s.at.w, h: s.at.h } : { w: s.canvas.width, h: s.canvas.height });
  const order = sprites.map((_, i) => i).sort((a, b) => size(sprites[b]).h - size(sprites[a]).h);
  const places = new Array<{ x: number; y: number }>(sprites.length);
  let x = 0;
  let y = 0;
  let shelf = 0;
  let wide = 0;
  for (const i of order) {
    const { w, h } = size(sprites[i]);
    if (w > SIDE) return null;
    if (x + w > SIDE) {
      x = 0;
      y += shelf + GAP;
      shelf = 0;
    }
    places[i] = { x, y };
    x += w + GAP;
    wide = Math.max(wide, x);
    shelf = Math.max(shelf, h);
  }
  if (y + shelf > SIDE || !sprites.length) return null;
  const canvas: AnyCanvas = newCanvas(wide, y + shelf);
  const g = context2d(canvas);
  if (!g) return null;
  return sprites.map((s, i) => {
    const { w, h } = size(s);
    drawSheetSprite(g, s, places[i].x, places[i].y, w, h);
    return { ...s, canvas, at: { ...places[i], w, h } };
  });
}
