/**
 * What the garden is drawn with. Its scenes use a handful of a canvas's own words (move,
 * turn, lay an image down), and the brush of the graphics chip knows the same ones
 * (chip/Brush.ts). What is neither has a word of its own here. So there is one garden,
 * drawn in two ways.
 */
import type { Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { css, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { Brush } from "@/components/ufuq/garden/chip/Brush";

export interface Pen {
  globalAlpha: number;
  globalCompositeOperation: GlobalCompositeOperation;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  scale(x: number, y: number): void;
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  drawImage(image: CanvasImageSource, x: number, y: number, w: number, h: number): void;
  drawImage(image: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, x: number, y: number, w: number, h: number): void;
}

/** The graphics chip draws, and not the browser. */
export const onChip = (g: Pen): g is Brush => g instanceof Brush;

/** A small round spot, `rx` and `ry` from its middle to its edge. */
export function dot(g: Pen, x: number, y: number, rx: number, ry: number, colour: Rgb) {
  if (onChip(g)) {
    g.dot(x, y, rx, ry, colour);
    return;
  }
  const c = g as Ctx2D;
  c.fillStyle = css(colour);
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}

/** A line of one width, smooth through these points. */
export function line(g: Pen, X: readonly number[], Y: readonly number[], width: number, colour: Rgb, a = 1) {
  if (onChip(g)) {
    g.line(X, Y, width, colour, a);
    return;
  }
  const c = g as Ctx2D;
  const n = X.length - 1;
  c.lineCap = "round";
  c.strokeStyle = css(colour, a);
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(X[0]!, Y[0]!);
  for (let i = 1; i < n; i++) c.quadraticCurveTo(X[i]!, Y[i]!, (X[i]! + X[i + 1]!) / 2, (Y[i]! + Y[i + 1]!) / 2);
  c.lineTo(X[n]!, Y[n]!);
  c.stroke();
}
