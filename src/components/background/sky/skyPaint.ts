/**
 * The Moon in tonight's real phase, painted once and then only moved. Drawn by the
 * code, never photographed. It is a generator that rests between rows, so a slow
 * phone never waits on it.
 */
import { clamp, fbm, noise2, smooth, TAU } from "@/components/ufuq/garden/gardenNoise";

type Painting = Generator<void, HTMLCanvasElement | null, void>;

function sheet(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const g = canvas.getContext("2d");
  return g ? { canvas, g, image: g.createImageData(canvas.width, canvas.height) } : null;
}

/** Its seas, as seen from the north: across, up, size, darkness. */
const SEAS: Array<[number, number, number, number]> = [
  [-0.34, 0.4, 0.36, 0.95], [0.22, 0.4, 0.27, 0.85], [0.42, 0.12, 0.27, 0.9], [-0.56, 0.02, 0.38, 0.8],
  [-0.22, -0.34, 0.27, 0.62], [0.66, 0.34, 0.13, 0.8], [0.02, 0.14, 0.24, 0.5], [0.5, -0.16, 0.2, 0.55],
];

/** `phase`: 0 new, 0.5 full (moonPhase). The dark side is left out: it is sky, not a black disc. */
export function* paintMoon(radius: number, phase: number): Painting {
  const n = Math.ceil(radius * 2 + 4);
  const s = sheet(n, n);
  if (!s) return null;
  const turn = phase * TAU;
  const tilt = -0.34;
  const { data } = s.image;
  for (let y = 0; y < n; y++) {
    if (y % 16 === 15) yield;
    for (let x = 0; x < n; x++) {
      const a = (x - n / 2) / radius;
      const b = -(y - n / 2) / radius;
      const q = a * a + b * b;
      if (q > 1.06) continue;
      const z = Math.sqrt(Math.max(0, 1 - q));
      const u = a * Math.cos(tilt) - b * Math.sin(tilt);
      const v = a * Math.sin(tilt) + b * Math.cos(tilt);
      const wx = (fbm(u * 3.2 + 9, v * 3.2 + 2, 5) - 0.5) * 0.5;
      const wy = (fbm(u * 3.2 + 1, v * 3.2 + 7, 5) - 0.5) * 0.5;
      let bare = 1;
      for (const [sx, sy, size, dark] of SEAS) bare *= 1 - dark * smooth(size * 1.5, size * 0.3, Math.hypot(u + wx - sx, v + wy - sy));
      const sea = (1 - bare) * (0.72 + 0.56 * fbm(u * 6 + 30, v * 6, 4));
      const rays = Math.max(0, 1 - Math.hypot(u + 0.12, v + 0.74) * 1.1) ** 2 * (0.6 + 0.4 * noise2(Math.atan2(v + 0.74, u + 0.12) * 9, 3));
      const rough = (fbm(u * 11 + 4, v * 11, 4) - 0.5) * 0.16;
      const sun = u * Math.sin(turn) - z * Math.cos(turn) + rough * 0.5 * (1 - Math.abs(Math.cos(turn)));
      const light = (0.97 - 0.3 * sea + rays * 0.12 + rough * 0.8) * (0.84 + 0.16 * z);
      const o = (y * n + x) * 4;
      data[o] = clamp(light * 262, 0, 255);
      data[o + 1] = clamp(light * 251, 0, 255);
      data[o + 2] = clamp(light * 228, 0, 255);
      data[o + 3] = clamp((1 - Math.sqrt(q)) * radius + 0.5) * 255 * clamp(smooth(-0.05, 0.3, sun) * 1.05);
    }
  }
  s.g.putImageData(s.image, 0, 0);
  return s.canvas;
}
