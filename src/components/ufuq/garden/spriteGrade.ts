/** Puts a flower painted by plain day or night under the light of another hour. */
import { context2d, newCanvas } from "@/components/ufuq/garden/canvasKit";
import type { Rgb } from "@/components/ufuq/garden/gardenNoise";
import type { Sprite } from "@/components/ufuq/garden/gardenSprites";

/** What the hour's light multiplies colours by (of 255), and what it adds to them. */
export type Grade = { mul: Rgb; add: Rgb };

export const isPlain = (g: Grade) => g.mul.every((v) => v === 255) && g.add.every((v) => v === 0);

export function gradeSprite(s: Sprite | null, grade: Grade): Sprite | null {
  if (!s || isPlain(grade)) return s;
  const { width, height } = s.canvas;
  const canvas = newCanvas(width, height);
  const g = context2d(canvas, { willReadFrequently: true });
  if (!g) return s;
  g.drawImage(s.canvas, 0, 0);
  const image = g.getImageData(0, 0, width, height);
  const { data } = image;
  const mul = grade.mul.map((v) => v / 255);
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    for (let c = 0; c < 3; c++) data[i + c] = data[i + c] * mul[c] + grade.add[c];
  }
  g.putImageData(image, 0, 0);
  return { ...s, canvas };
}
