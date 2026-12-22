/**
 * Flowers as real shapes. Every petal and leaf is a curved surface — it bends
 * from its base to its rim, wraps around the heart, rolls back at the edge —
 * drawn into colour, direction and depth, and only then lit by the Moon or the
 * sun. Used to paint small images once; nothing here runs every frame.
 */
import { clamp, hex, lerp, mixRgb, noise2, smooth, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas } from "@/components/ufuq/garden/canvasKit";
import type { FlowerKind, Sprite, SpriteMode } from "@/components/ufuq/garden/gardenSprites";

type Vec = [number, number, number];
type Patch = {
  nu: number;
  nv: number;
  /** u: base → tip, v: −1 … 1 across; z runs up the stem. */
  pos: (u: number, v: number) => Vec;
  col: (u: number, v: number) => Rgb;
  /** How much light passes through. */
  trans: number;
  gloss: number;
};
type View = { elev: number; lean?: number; spin?: number; cx: number; cy: number };
type Light = { dir: Vec; sun: Vec; sky: Vec; bounce: Vec };

export const LIGHTS: Record<SpriteMode, { flower: Light; leaf: Light }> = {
  night: {
    flower: { dir: [-0.55, 0.62, 0.56], sun: [0.78, 0.78, 0.88], sky: [0.15, 0.17, 0.29], bounce: [0.03, 0.05, 0.07] },
    leaf: { dir: [-0.55, 0.62, 0.56], sun: [0.34, 0.5, 0.56], sky: [0.06, 0.12, 0.17], bounce: [0.02, 0.05, 0.07] },
  },
  day: {
    flower: { dir: [-0.55, 0.62, 0.56], sun: [1.08, 1, 0.84], sky: [0.33, 0.4, 0.5], bounce: [0.12, 0.2, 0.1] },
    leaf: { dir: [-0.55, 0.62, 0.56], sun: [1, 0.96, 0.78], sky: [0.3, 0.38, 0.42], bounce: [0.1, 0.18, 0.08] },
  },
};

function unit(v: Vec): Vec {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

const SS = 2;

/** Draw surfaces to an image of `px` pixels, `scale` pixels to one unit. */
function render(px: number, scale: number, patches: Patch[], view: View, light: Light, detail: number) {
  const out = newCanvas(px, px);
  const g = context2d(out);
  if (!g) return null;
  const N = px * SS;
  const k = scale * SS;
  const cx = N * view.cx;
  const cy = N * view.cy;
  const zb = new Float32Array(N * N).fill(-1e9);
  const nx = new Float32Array(N * N);
  const ny = new Float32Array(N * N);
  const nz = new Float32Array(N * N);
  const cr = new Float32Array(N * N);
  const cg = new Float32Array(N * N);
  const cb = new Float32Array(N * N);
  const tr = new Float32Array(N * N);
  const gl = new Float32Array(N * N);
  const se = Math.sin(view.elev);
  const ce = Math.cos(view.elev);
  const cl = Math.cos(view.lean ?? 0);
  const sl = Math.sin(view.lean ?? 0);
  const cs = Math.cos(view.spin ?? 0);
  const ss = Math.sin(view.spin ?? 0);

  for (const patch of patches) {
    const nu = Math.max(4, Math.round(patch.nu * detail));
    const nv = Math.max(4, Math.round(patch.nv * detail));
    const row = nv + 1;
    const count = (nu + 1) * row;
    const P = new Float32Array(count * 3);
    const C = new Float32Array(count * 3);
    const M = new Float32Array(count * 3);
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const o = (i * row + j) * 3;
        const [x, y, z] = patch.pos(i / nu, (j / nv) * 2 - 1);
        const x1 = x * cs - y * ss;
        const y1 = x * ss + y * cs;
        const x2 = x1 * cl + z * sl;
        const z2 = -x1 * sl + z * cl;
        P[o] = x2;
        P[o + 1] = y1 * se + z2 * ce;
        P[o + 2] = -y1 * ce + z2 * se;
        const c = patch.col(i / nu, (j / nv) * 2 - 1);
        C[o] = c[0];
        C[o + 1] = c[1];
        C[o + 2] = c[2];
      }
    }
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const a = (Math.max(0, i - 1) * row + j) * 3;
        const b = (Math.min(nu, i + 1) * row + j) * 3;
        const c = (i * row + Math.max(0, j - 1)) * 3;
        const d = (i * row + Math.min(nv, j + 1)) * 3;
        const ux = P[b] - P[a];
        const uy = P[b + 1] - P[a + 1];
        const uz = P[b + 2] - P[a + 2];
        const vx = P[d] - P[c];
        const vy = P[d + 1] - P[c + 1];
        const vz = P[d + 2] - P[c + 2];
        const n = unit([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
        const o = (i * row + j) * 3;
        M[o] = n[0];
        M[o + 1] = n[1];
        M[o + 2] = n[2];
      }
    }
    const triangle = (a: number, b: number, c: number) => {
      const ax = cx + P[a] * k;
      const ay = cy - P[a + 1] * k;
      const bx = cx + P[b] * k;
      const by = cy - P[b + 1] * k;
      const dx = cx + P[c] * k;
      const dy = cy - P[c + 1] * k;
      const area = (bx - ax) * (dy - ay) - (dx - ax) * (by - ay);
      if (Math.abs(area) < 1e-6) return;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, dx)));
      const x1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx, dx)));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, dy)));
      const y1 = Math.min(N - 1, Math.ceil(Math.max(ay, by, dy)));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const qx = x + 0.5;
          const qy = y + 0.5;
          const w1 = ((qx - ax) * (dy - ay) - (dx - ax) * (qy - ay)) / area;
          const w2 = ((bx - ax) * (qy - ay) - (qx - ax) * (by - ay)) / area;
          const w0 = 1 - w1 - w2;
          if (w0 < -1e-3 || w1 < -1e-3 || w2 < -1e-3) continue;
          const z = w0 * P[a + 2] + w1 * P[b + 2] + w2 * P[c + 2];
          const o = y * N + x;
          if (z <= zb[o]) continue;
          zb[o] = z;
          nx[o] = w0 * M[a] + w1 * M[b] + w2 * M[c];
          ny[o] = w0 * M[a + 1] + w1 * M[b + 1] + w2 * M[c + 1];
          nz[o] = w0 * M[a + 2] + w1 * M[b + 2] + w2 * M[c + 2];
          cr[o] = w0 * C[a] + w1 * C[b] + w2 * C[c];
          cg[o] = w0 * C[a + 1] + w1 * C[b + 1] + w2 * C[c + 1];
          cb[o] = w0 * C[a + 2] + w1 * C[b + 2] + w2 * C[c + 2];
          tr[o] = patch.trans;
          gl[o] = patch.gloss;
        }
      }
    };
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = (i * row + j) * 3;
        const b = ((i + 1) * row + j) * 3;
        triangle(a, b, b + 3);
        triangle(a, b + 3, a + 3);
      }
    }
  }

  // Light it: the sun or the Moon, the sky above, the grass below, and shade where petals overlap.
  const near = blurDepth(zb, N, Math.max(2, Math.round(N * 0.018)));
  const wide = blurDepth(zb, N, Math.max(4, Math.round(N * 0.07)));
  const D = unit(light.dir);
  const H = unit([D[0], D[1], D[2] + 1]);
  const image = g.createImageData(px, px);
  const lit = new Float32Array(N * N * 3);
  for (let o = 0; o < N * N; o++) {
    if (zb[o] < -1e8) continue;
    const l = (nz[o] < 0 ? -1 : 1) / (Math.hypot(nx[o], ny[o], nz[o]) || 1);
    const x = nx[o] * l;
    const y = ny[o] * l;
    const z = nz[o] * l;
    const nl = x * D[0] + y * D[1] + z * D[2];
    const diffuse = Math.pow(clamp((nl + 0.28) / 1.28), 1.25);
    const through = clamp(-nl + 0.25) * tr[o];
    const up = y * 0.5 + 0.5;
    const s = k * 0.5;
    const shade = clamp(1 - Math.max(0, near[o] - zb[o]) * s * 0.11 - Math.max(0, wide[o] - zb[o]) * s * 0.03, 0.18, 1);
    const rim = clamp((zb[o] - near[o]) * s * 0.09, 0, 0.5);
    const shine = Math.pow(Math.max(0, x * H[0] + y * H[1] + z * H[2]), 26) * gl[o];
    const velvet = Math.pow(1 - z, 3) * 0.22;
    for (let q = 0; q < 3; q++) {
      const c = (q === 0 ? cr[o] : q === 1 ? cg[o] : cb[o]) / 255;
      const open = Math.pow(shade, 1.15 - 0.75 * c);
      const sum = light.sun[q] * (diffuse + through * 0.8) * (0.35 + 0.65 * open) + light.sky[q] * (0.35 + 0.65 * up) * open + light.bounce[q] * (1 - up) * open;
      lit[o * 3 + q] = (c * sum + (c * 0.5 + 0.25) * (rim * light.sun[q] * 0.55 + velvet * light.sky[q]) + shine * light.sun[q]) * 255;
    }
  }
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      let r = 0;
      let gg = 0;
      let b = 0;
      let a = 0;
      for (let j = 0; j < SS; j++) {
        for (let i = 0; i < SS; i++) {
          const o = (y * SS + j) * N + x * SS + i;
          if (zb[o] < -1e8) continue;
          r += lit[o * 3];
          gg += lit[o * 3 + 1];
          b += lit[o * 3 + 2];
          a += 1;
        }
      }
      if (!a) continue;
      const o = (y * px + x) * 4;
      image.data[o] = r / a;
      image.data[o + 1] = gg / a;
      image.data[o + 2] = b / a;
      image.data[o + 3] = (a / (SS * SS)) * 255;
    }
  }
  g.putImageData(image, 0, 0);
  return out;
}

/** The average depth around each point, counting only what is drawn. */
function blurDepth(zb: Float32Array, N: number, r: number): Float32Array {
  const W = N + 1;
  const sum = new Float64Array(W * W);
  const hits = new Float64Array(W * W);
  for (let y = 0; y < N; y++) {
    let a = 0;
    let m = 0;
    for (let x = 0; x < N; x++) {
      const z = zb[y * N + x];
      if (z > -1e8) {
        a += z;
        m += 1;
      }
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + a;
      hits[(y + 1) * W + x + 1] = hits[y * W + x + 1] + m;
    }
  }
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const y0 = Math.max(0, y - r) * W;
    const y1 = Math.min(N, y + r + 1) * W;
    for (let x = 0; x < N; x++) {
      if (zb[y * N + x] < -1e8) continue;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(N, x + r + 1);
      const m = hits[y1 + x1] - hits[y0 + x1] - hits[y1 + x0] + hits[y0 + x0];
      out[y * N + x] = m ? (sum[y1 + x1] - sum[y0 + x1] - sum[y1 + x0] + sum[y0 + x0]) / m : 0;
    }
  }
  return out;
}

// ───────────────────────── Petals and leaves ─────────────────────────

type Hue = { deep: Rgb; mid: Rgb; edge: Rgb };
const hue = (deep: string, mid: string, edge: string): Hue => ({ deep: hex(deep), mid: hex(mid), edge: hex(edge) });

const ROSE_HUES = [hue("#4e0312", "#b30f2c", "#e0425f"), hue("#b84a6c", "#f09ab2", "#ffe0e6"), hue("#c45a10", "#f7b04c", "#ffe6a6"), hue("#dba35c", "#fbe9cd", "#fffaf0")];
const TULIP_HUES = [hue("#7a0e1a", "#e2455c", "#ffb0b8"), hue("#a8480e", "#f08a3c", "#ffd8a0"), hue("#a8780c", "#f6cc4e", "#fff3b8"), hue("#5a2478", "#a765c9", "#e8c8f6")];
const POPPY_HUE = hue("#a8240e", "#ef5a34", "#ffb08a");
const LEAF = { dark: hex("#1d4a22"), mid: hex("#3f8034"), light: hex("#86b84e"), young: hex("#8a4a34") };

type PetalShape = {
  az: number;
  L: number;
  W: number;
  r0: number;
  /** The angle from upright, from base (0) to rim (1). */
  th: (u: number) => number;
  col: Patch["col"];
  cup?: number;
  roll?: number;
  ruf?: number;
  seed?: number;
  twist?: number;
  wrap?: number;
  flat?: number;
  trans?: number;
  gloss?: number;
  nu?: number;
  nv?: number;
  z0?: number;
};

function petal(shape: PetalShape): Patch {
  const { az, L, W, r0, th, col, cup = 0, roll = 0, ruf = 0, seed = 1, twist = 0, wrap = 1, flat = 0.5, trans = 0.5, gloss = 0.12, nu = 18, nv = 14, z0 = 0 } = shape;
  const n = 32;
  const R = [r0];
  const Z = [z0];
  for (let i = 0; i < n; i++) {
    const a = th((i + 0.5) / n);
    R.push(R[i] + (Math.sin(a) * L) / n);
    Z.push(Z[i] + (Math.cos(a) * L) / n);
  }
  const at = (line: number[], u: number) => {
    const i = Math.min(n - 1, Math.floor(u * n));
    return lerp(line[i], line[i + 1], u * n - i);
  };
  return {
    nu,
    nv,
    trans,
    gloss,
    col,
    pos: (u, v) => {
      const r = at(R, u);
      const a = th(u);
      const x = v * W * Math.pow(u, flat) * Math.sqrt(Math.max(0, 1 - Math.pow(u, 6)));
      const angle = az + (x / Math.max(r, W * 0.34)) * wrap;
      const v2 = v * v;
      const wave = (ruf ? ruf * u * u * (noise2(v * 3.1 + seed * 7, u * 2.2 + seed) - 0.5) * 2 : 0) + cup * v2 * u - roll * v2 * v2 * u;
      const rr = r * (1 + twist * v) - Math.cos(a) * wave;
      const side = x * (1 - wrap);
      return [Math.cos(angle) * rr - Math.sin(az) * side, Math.sin(angle) * rr + Math.cos(az) * side, at(Z, u) + Math.sin(a) * wave];
    },
  };
}

function orb(x: number, y: number, z: number, r: number, rz: number, color: Rgb, o: Partial<Patch> = {}): Patch {
  return {
    nu: 8,
    nv: 10,
    trans: 0.1,
    gloss: 0.3,
    ...o,
    col: () => color,
    pos: (u, v) => {
      const a = u * Math.PI;
      const b = v * Math.PI;
      return [x + Math.sin(a) * Math.cos(b) * r, y + Math.sin(a) * Math.sin(b) * r, z + Math.cos(a) * rz];
    },
  };
}

/** A deep heart to a pale rim, with faint veins. */
function petalColour(h: Hue, inner: number, seed: number): Patch["col"] {
  return (u, v) => {
    const t = clamp(u * 0.95 + (noise2(v * 16 + seed, u * 2.5) - 0.5) * 0.12 - inner * 0.16);
    const c = t < 0.55 ? mixRgb(h.deep, h.mid, smooth(0, 0.55, t)) : mixRgb(h.mid, h.edge, smooth(0.62, 1.05, t) * 0.9);
    return mixRgb(c, h.edge, smooth(0.88, 1, Math.max(u, Math.abs(v) * u)) * 0.32);
  };
}

/** `s`: 0 a tight bud … 1 fully open. The outer petals go first, each in its own time. */
function rose(s: number, h: Hue, seed: number): Patch[] {
  const patches: Patch[] = [];
  const parted = smooth(0.08, 0.5, s);
  for (let i = 0; i < 5; i++) {
    patches.push(
      petal({
        az: (i / 5) * TAU + 0.3, L: 0.62, W: 0.105, r0: 0.06, z0: -0.05, flat: 0.3, wrap: 0.9, nu: 12, nv: 6, trans: 0.3, seed: seed + i,
        th: (u) => lerp(lerp(1.05, -0.32, smooth(0, 0.8, u)), 1.5 + u * 0.9, parted),
        col: (u) => mixRgb(LEAF.mid, LEAF.light, u * 0.7),
      }),
    );
  }
  patches.push(orb(0, 0, -0.09, 0.11, 0.13, LEAF.mid));
  const n = 32;
  const rnd = seededRandom(seed * 91);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const o = smooth(0, 1, clamp((s * 1.02 - 0.12 - (1 - t) * 0.58) / 0.4));
    const full = lerp(0.1, 1.34, Math.pow(t, 1.15)) + (rnd() - 0.5) * 0.16;
    const curl = lerp(0.05, 0.95, t * t) * o;
    patches.push(
      petal({
        az: i * 2.39996 + rnd() * 0.25,
        L: lerp(0.5, 1, Math.pow(t, 0.6)) * lerp(0.8, 1, s),
        W: lerp(0.26, 0.62, Math.pow(t, 0.7)) * lerp(0.86, 1, o),
        r0: 0.015 + 0.1 * t,
        twist: lerp(0.16, 0.03, t),
        ruf: lerp(0.02, 0.075, t) * o,
        roll: 0.1 * t * o,
        cup: 0.05 * (1 - t),
        seed: i + seed * 40,
        trans: 0.55,
        gloss: 0.06,
        th: (u) => lerp(lerp(0.95, -0.46, smooth(0, 0.75, u)) * (0.55 + 0.45 * t), lerp(full * 1.12 + 0.12, full * 0.78, smooth(0, 0.55, u)) + curl * smooth(0.62, 1, u) * 1.15, o),
        col: petalColour(h, 1 - t, i * 13 + seed),
      }),
    );
  }
  return patches;
}

function tulip(s: number, h: Hue, seed: number): Patch[] {
  const o = smooth(0, 1, s);
  return Array.from({ length: 6 }, (_, i) => {
    const inner = i < 3;
    const base = petalColour(h, 0, i);
    return petal({
      az: (i / 3) * TAU + (inner ? 0.5 : 1.55), L: 1.18, W: 0.5, r0: inner ? 0.05 : 0.08, flat: 0.42, twist: 0.05, seed: i + seed, ruf: 0.02, roll: 0.05 * o, trans: 0.75, gloss: 0.22,
      th: (u) => lerp(1.15, -0.1, smooth(0, 0.42, u)) + lerp(-0.24, 0.3, o) * u + o * 0.28 * smooth(0.75, 1, u),
      col: (u, v) => mixRgb(base(u, v), h.edge, Math.exp(-v * v * 26) * 0.3 * u),
    });
  });
}

function poppy(s: number, h: Hue, seed: number): Patch[] {
  const o = smooth(0.12, 1, s);
  const black = hex("#1c0408");
  const patches = Array.from({ length: 5 }, (_, i) => {
    const base = petalColour(h, 0, i * 5);
    return petal({
      az: (i / 5) * TAU + (i % 2) * 0.25, L: 0.92 * lerp(0.6, 1, o), W: 0.72, r0: 0.05, ruf: 0.17, seed: i * 3 + seed, twist: 0.07, trans: 0.95, gloss: 0.03, nu: 22, nv: 20,
      th: (u) => lerp(lerp(0.9, -0.5, u), lerp(1.12, 0.8, u) + smooth(0.75, 1, u) * 0.45, o),
      col: (u, v) => mixRgb(mixRgb(base(u, v), h.deep, (noise2(v * 30 + i * 9, u * 3) - 0.5) * 0.16 + 0.05), black, smooth(0.24, 0.1, u) * 0.85),
    });
  });
  if (s > 0.3) {
    patches.push(orb(0, 0, 0.12, 0.1, 0.12, hex("#6d8a4a")));
    const rnd = seededRandom(seed);
    for (let i = 0; i < 26; i++) {
      const a = rnd() * TAU;
      const r = (0.12 + rnd() * 0.13) * o;
      patches.push(orb(Math.cos(a) * r, Math.sin(a) * r, 0.1 + rnd() * 0.13, 0.02, 0.028, hex(i % 3 ? "#2a1a18" : "#8a6a3a"), { nu: 4, nv: 5 }));
    }
  }
  return patches;
}

function daisy(s: number, seed: number): Patch[] {
  const o = smooth(0, 1, s);
  const rnd = seededRandom(seed);
  const patches: Patch[] = [];
  const cream = hex("#e6dfc8");
  const white = hex("#ffffff");
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 17; i++) {
      const droop = (rnd() - 0.5) * 0.22;
      patches.push(
        petal({
          az: ((i + k * 0.5) / 17) * TAU + (rnd() - 0.5) * 0.08, L: 0.74 * lerp(0.55, 1, o), W: 0.085, r0: 0.2, wrap: 0.1, flat: 0.16, z0: -0.02 * k, roll: -0.02, nu: 10, nv: 5, trans: 0.7, gloss: 0.05, seed: i,
          th: (u) => lerp(0.1 - u * 0.5, 1.42 + droop + k * 0.1 + u * 0.22, o),
          col: (u, v) => mixRgb(cream, white, smooth(0, 0.4, u) - Math.abs(v) * 0.1),
        }),
      );
    }
  }
  const gold = hex("#ffc928");
  const amber = hex("#c9780c");
  patches.push({
    nu: 14, nv: 26, trans: 0.1, gloss: 0.1,
    pos: (u, v) => [Math.cos(v * Math.PI) * 0.25 * u, Math.sin(v * Math.PI) * 0.25 * u, 0.13 * Math.sqrt(Math.max(0, 1 - u * u)) + 0.012 * Math.sin(u * 40) * Math.cos(v * 40)],
    col: (u, v) => mixRgb(gold, amber, smooth(0.3, 1, u) * 0.7 + (noise2(u * 14, v * 22) - 0.5) * 0.5),
  });
  return patches;
}

function jasmine(s: number, seed: number): Patch[] {
  const rnd = seededRandom(seed);
  const patches: Patch[] = [];
  const spots: Array<[number, number, number, number]> = [[0, 0, 0.1, 1], [-0.46, -0.2, -0.05, 0.82], [0.44, -0.24, 0, 0.86], [0.1, 0.4, -0.1, 0.72], [-0.3, 0.3, -0.14, 0.6]];
  const throat = hex("#fff0d0");
  const white = hex("#ffffff");
  const blush = hex("#f3bcd0");
  spots.forEach(([x, y, z, k], n) => {
    const o = smooth(0, 1, clamp(s * 1.5 - n * 0.12));
    const turn = rnd() * TAU;
    for (let i = 0; i < 5; i++) {
      const p = petal({
        az: turn + (i / 5) * TAU, L: 0.4 * k * lerp(0.7, 1, o), W: 0.13 * k, r0: 0.02, wrap: 0.4, flat: 0.36, twist: 0.1, nu: 10, nv: 6, trans: 0.8, gloss: 0.1, seed: i,
        th: (u) => lerp(0.05 - u * 0.3, 1.25 + u * 0.3, o),
        col: (u) => mixRgb(throat, o < 0.5 ? blush : white, smooth(0, 0.5, u)),
      });
      patches.push({ ...p, pos: (u, v) => { const a = p.pos(u, v); return [a[0] + x, a[1] + y, a[2] + z]; } });
    }
    patches.push(orb(x, y, z + 0.02, 0.03, 0.04, hex("#e8b83a"), { nu: 4, nv: 6 }));
  });
  return patches;
}

function lavender(s: number, seed: number): Patch[] {
  const rnd = seededRandom(seed);
  const patches: Patch[] = [];
  const deep = hex("#4a2f8c");
  const pale = hex("#cdb8fa");
  for (let k = 0; k < 13; k++) {
    const t = k / 12;
    if (s * 1.6 - t * 0.6 <= 0) continue;
    const o = clamp(s * 1.6 - t * 0.6);
    const z = k * 0.17 - 0.35 - (k < 2 ? 0.16 * (2 - k) : 0);
    const n = k % 3 === 2 ? 5 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + k * 0.7 + rnd() * 0.5;
      const r = (0.2 - t * 0.12) * (0.55 + 0.6 * rnd()) * o;
      patches.push(orb(Math.cos(a) * r, Math.sin(a) * r, z + rnd() * 0.1, 0.07 * (1 - t * 0.4) * (0.4 + 0.6 * o), 0.1 * (0.4 + 0.6 * o), mixRgb(deep, pale, clamp(rnd() * 0.75 + t * 0.2)), { nu: 5, nv: 6, trans: 0.5, gloss: 0.06 }));
    }
  }
  return patches;
}

type LeafShape = { L?: number; W?: number; fold?: number; bend?: number; teeth?: number; young?: number; base?: Vec; dir?: number; k?: number };

function leaf({ L = 1, W = 0.3, fold = 0.5, bend = 0.5, teeth = 0, young = 0, base = [0, 0, 0], dir = 0, k = 1 }: LeafShape): Patch {
  const half = (u: number) => W * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.78)), 0.85) * (1 + teeth * (((u * 13) % 1) - 0.5) * (u < 0.96 ? 1 : 0));
  const cd = Math.cos(dir);
  const sd = Math.sin(dir);
  return {
    nu: teeth ? 52 : 26, nv: 10, trans: 0.6, gloss: 0.22,
    col: (u, v) => {
      const rib = Math.exp(-v * v * 90);
      const vein = smooth(0.75, 1, Math.cos((u * 9 - Math.abs(v) * 1.6) * TAU * 0.8)) * 0.3;
      const green = mixRgb(mixRgb(LEAF.dark, LEAF.mid, 0.55 + 0.4 * u), LEAF.light, clamp(rib * 0.7 + vein * 0.5 + (noise2(u * 9, v * 6) - 0.5) * 0.25));
      return mixRgb(green, LEAF.young, young * 0.75);
    },
    pos: (u, v) => {
      const x = u * L * Math.cos(bend * u * 0.55) * k;
      const y = v * half(u) * Math.cos(fold * 0.7) * k;
      const z = (-Math.sin(bend * u * u) * L * 0.55 + Math.abs(v) * half(u) * fold) * k;
      return [base[0] + x * cd - y * sd, base[1] + x * sd + y * cd, base[2] + z];
    },
  };
}

/** Five leaflets on one stalk, as roses have; `young`: small, folded and bronze. */
function roseLeaf(young: number, open: number): Patch[] {
  const rnd = seededRandom(5);
  const fold = lerp(1.5, 0.42, open);
  const stalk = mixRgb(LEAF.mid, LEAF.young, young * 0.7);
  const patches: Patch[] = [{ nu: 14, nv: 4, trans: 0.2, gloss: 0.1, col: () => stalk, pos: (u, v) => [u * 0.62, v * 0.014, -0.05 * u * u] }];
  for (const [x, a, k] of [[0.24, 1, 0.4], [0.24, -1, 0.4], [0.44, 1, 0.46], [0.44, -1, 0.46], [0.6, 0, 0.54]]) {
    patches.push(leaf({ W: 0.33, fold, bend: 0.55 + rnd() * 0.25, teeth: 0.22, young, k, base: [x, 0, -0.05 * x * x], dir: a * lerp(0.3, 1.05, open) + (rnd() - 0.5) * 0.15 }));
  }
  return patches;
}

// ───────────────────────── Images ─────────────────────────

/** How many steps a flower is painted in, from bud to full bloom; between two steps they are blended. */
export const MODEL_STAGES = 22;

const ELEVATION: Record<FlowerKind, [number, number]> = { rose: [0.72, 0.52], tulip: [0.22, 0.3], poppy: [0.55, 0.42], daisy: [0.62, 0.46], jasmine: [0.9, 0.8], lavender: [0.12, 0.12] };

function patchesFor(kind: FlowerKind, variant: number, s: number, seed: number): Patch[] {
  switch (kind) {
    case "rose": return rose(s, ROSE_HUES[variant % ROSE_HUES.length], seed);
    case "tulip": return tulip(s, TULIP_HUES[variant % TULIP_HUES.length], seed);
    case "poppy": return poppy(s, POPPY_HUE, seed);
    case "daisy": return daisy(s, seed);
    case "jasmine": return jasmine(s, seed);
    case "lavender": return lavender(s, seed);
  }
}

/** One flower head, `size` pixels across when open, held where its stem ends. `view`: 0 or 1, turned either way. */
export function modelFlowerHead(kind: FlowerKind, variant: number, stage: number, size: number, mode: SpriteMode, dpr: number, view = 0): Sprite | null {
  const w = size * 1.5;
  const px = Math.max(8, Math.round(w * dpr));
  const cy = kind === "tulip" ? 0.8 : kind === "lavender" ? 0.82 : 0.6;
  const canvas = render(
    px,
    px * (kind === "lavender" ? 0.32 : 0.33),
    patchesFor(kind, variant, clamp(stage), 1 + view),
    { elev: ELEVATION[kind][view % 2], lean: view % 2 ? -0.22 : 0.2, spin: 1 + view, cx: 0.5, cy },
    LIGHTS[mode].flower,
    clamp(px / 190, 0.55, 1),
  );
  return canvas ? { canvas, w, h: w, ax: w / 2, ay: w * (cy + (kind === "rose" ? 0.02 : 0)) } : null;
}

export type LeafKind = "rose" | "rose2" | "young" | "blade";

/** A leaf, held at its stalk and pointing right. */
export function modelLeaf(kind: LeafKind, mode: SpriteMode, dpr: number): Sprite | null {
  const w = kind === "blade" ? 40 : 34;
  const px = Math.round(w * dpr);
  const cy = kind === "blade" ? 0.35 : 0.5;
  const patches = kind === "blade" ? [leaf({ L: 1.25, W: 0.1, fold: 0.6, bend: 0.7 })] : kind === "young" ? roseLeaf(0.4, 0.6) : roseLeaf(0, 1);
  const canvas = render(px, px * 0.72, patches, { elev: kind === "blade" ? 0.5 : kind === "rose2" ? 0.62 : 0.95, cx: 0.06, cy }, LIGHTS[mode].leaf, 0.8);
  return canvas ? { canvas, w, h: w, ax: w * 0.06, ay: w * cy } : null;
}

/** A scarlet pomegranate blossom for the tree. */
export function modelBlossom(seed: number, mode: SpriteMode, dpr: number) {
  const px = Math.round(17 * dpr);
  return render(px, px * 0.4, poppy(0.9, POPPY_HUE, seed), { elev: 0.8, cx: 0.5, cy: 0.55 }, LIGHTS[mode].flower, 0.55);
}

/** A pomegranate, with its little crown. */
export function modelFruit(mode: SpriteMode, dpr: number) {
  const px = Math.round(17 * dpr);
  const crown = hex("#a83420");
  const patches = [orb(0, 0, 0, 1, 0.95, hex("#c22a24"), { nu: 14, nv: 20, gloss: 0.8 })];
  for (let i = 0; i < 5; i++) patches.push(petal({ az: (i * TAU) / 5, L: 0.5, W: 0.16, r0: 0.12, z0: 0.85, th: (u) => 0.1 + u * 0.5, col: () => crown, nu: 5, nv: 4 }));
  return render(px, px * 0.36, patches, { elev: 0.15, cx: 0.5, cy: 0.58 }, LIGHTS[mode].flower, 1);
}
