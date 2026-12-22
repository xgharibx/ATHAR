/**
 * A glass bead, drawn once by the code: a dark body, a sharp window of moonlight
 * at the upper left, light gathered on the far side, a thin lit rim. The light
 * stands still while beads move, so a bead is drawn once and never turned.
 */
import { clamp, fbm, type Rgb } from "@/components/ufuq/garden/gardenNoise";

const L: Rgb = [-0.56, 0.62, 0.55];
const HALF = Math.hypot(L[0], L[1], L[2] + 1);

export function paintBead(radius: number, body: Rgb, inner: Rgb, light: Rgb, scale: number): HTMLCanvasElement {
  const r = radius * scale;
  const n = Math.ceil(r * 2 + 6);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const g = canvas.getContext("2d");
  if (!g) return canvas;
  const image = g.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const a = (x + 0.5 - n / 2) / r;
      const b = -(y + 0.5 - n / 2) / r;
      const d = a * a + b * b;
      if (d > 1.15) continue;
      const z = Math.sqrt(Math.max(0, 1 - d));
      const facing = a * L[0] + b * L[1] + z * L[2];
      const lit = clamp(facing * 0.75 + 0.3);
      const window = clamp((a * L[0] + b * L[1] + z * (L[2] + 1)) / HALF) ** 46;
      const gathered = clamp(-(a * L[0] + b * L[1]) * 0.9 + 0.1) ** 1.7 * z;
      const rim = (1 - z) ** 2.6;
      const vein = (fbm(a * 2.6 + 4, b * 2.6 + radius, 3) - 0.5) * 0.22;
      const o = (y * n + x) * 4;
      for (let c = 0; c < 3; c++) {
        image.data[o + c] = clamp(
          body[c]! * (0.1 + lit * lit * (0.62 + vein * 1.6)) + body[c]! * gathered * 2.5 + inner[c]! * (0.42 * z + 1.1 * gathered) + light[c]! * (window * 1.15 + rim * clamp(facing + 0.5) * 0.4),
          0, 255,
        );
      }
      image.data[o + 3] = clamp((1 - Math.sqrt(d)) * r + 0.5) * 255;
    }
  }
  g.putImageData(image, 0, 0);
  return canvas;
}

/** A soft gold light, for a bead just counted. */
export function paintGlow(size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) return canvas;
  const half = size / 2;
  const fill = g.createRadialGradient(half, half, 0, half, half, half);
  fill.addColorStop(0, "rgba(255,226,170,0.85)");
  fill.addColorStop(0.2, "rgba(255,206,128,0.36)");
  fill.addColorStop(0.5, "rgba(255,196,110,0.08)");
  fill.addColorStop(1, "rgba(255,190,100,0)");
  g.fillStyle = fill;
  g.fillRect(0, 0, size, size);
  return canvas;
}
