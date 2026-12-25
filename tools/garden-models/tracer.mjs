/**
 * Works out how light falls on a model, by following rays. Each light is kept apart, so the app can mix them for any hour:
 *   high and low sun from the left (the high one serves the Moon too), the open sky, and the model's own lamps.
 * All are grey: the colour of things is a picture of its own.
 */
import { noise } from "./mesh.mjs";

const NODE = 8;
/** A tree of boxes over the triangles, in memory every worker can read. */
export function plant(mesh) {
  const n = mesh.count, P = Float32Array.from(mesh.p), order = new Uint32Array(n), box = new Float32Array(n * 6), mid = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { order[i] = i; for (let k = 0; k < 3; k++) { const a = P[i * 9 + k], b = P[i * 9 + 3 + k], c = P[i * 9 + 6 + k]; box[i * 6 + k] = Math.min(a, b, c); box[i * 6 + 3 + k] = Math.max(a, b, c); mid[i * 3 + k] = (box[i * 6 + k] + box[i * 6 + 3 + k]) / 2; } }
  const nodes = []; const BINS = 12;
  const make = (from, to) => {
    const at = nodes.length; const b = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30], c = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30];
    for (let i = from; i < to; i++) { const t = order[i]; for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], box[t * 6 + k]); b[k + 3] = Math.max(b[k + 3], box[t * 6 + 3 + k]); c[k] = Math.min(c[k], mid[t * 3 + k]); c[k + 3] = Math.max(c[k + 3], mid[t * 3 + k]); } }
    nodes.push([...b, 0, 0]); const many = to - from; let best = 1e30, axis = -1, cut = 0;
    if (many > 3) for (let k = 0; k < 3; k++) {
      const w = c[k + 3] - c[k]; if (w < 1e-7) continue; const bins = Array.from({ length: BINS }, () => [0, 1e30, 1e30, 1e30, -1e30, -1e30, -1e30]);
      for (let i = from; i < to; i++) { const t = order[i], q = bins[Math.min(BINS - 1, Math.floor(((mid[t * 3 + k] - c[k]) / w) * BINS))]; q[0]++; for (let j = 0; j < 3; j++) { q[1 + j] = Math.min(q[1 + j], box[t * 6 + j]); q[4 + j] = Math.max(q[4 + j], box[t * 6 + 3 + j]); } }
      const area = (q) => { const x = q[4] - q[1], y = q[5] - q[2], z = q[6] - q[3]; return x < 0 ? 0 : x * y + y * z + z * x; }, grow = (a, q) => { a[0] += q[0]; for (let j = 0; j < 3; j++) { a[1 + j] = Math.min(a[1 + j], q[1 + j]); a[4 + j] = Math.max(a[4 + j], q[4 + j]); } };
      const right = []; let acc = [0, 1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; for (let i = BINS - 1; i > 0; i--) { grow(acc, bins[i]); right[i] = area(acc) * acc[0]; } acc = [0, 1e30, 1e30, 1e30, -1e30, -1e30, -1e30];
      for (let i = 0; i < BINS - 1; i++) { grow(acc, bins[i]); const cost = area(acc) * acc[0] + right[i + 1]; if (acc[0] && acc[0] < many && cost < best) { best = cost; axis = k; cut = i + 1; } }
    }
    if (axis < 0) { nodes[at][6] = from; nodes[at][7] = many; return at; }
    const w = c[axis + 3] - c[axis]; let i = from, j = to - 1; while (i <= j) { if (Math.min(BINS - 1, Math.floor(((mid[order[i] * 3 + axis] - c[axis]) / w) * BINS)) < cut) i++; else { const t = order[i]; order[i] = order[j]; order[j--] = t; } }
    make(from, i); nodes[at][6] = make(i, to); nodes[at][7] = 0; return at;
  };
  make(0, n);
  const share = (T, len) => new T(new SharedArrayBuffer(len * T.BYTES_PER_ELEMENT)); const N = share(Float32Array, nodes.length * NODE), T = share(Float32Array, n * 9), Q = share(Float32Array, n * 9), M = share(Uint8Array, n), K = share(Float32Array, n), S = share(Uint8Array, n);
  nodes.forEach((q, i) => N.set(q, i * NODE));
  for (let i = 0; i < n; i++) { const t = order[i], a = t * 9; for (let k = 0; k < 3; k++) { T[i * 9 + k] = P[a + k]; T[i * 9 + 3 + k] = P[a + 3 + k] - P[a + k]; T[i * 9 + 6 + k] = P[a + 6 + k] - P[a + k]; } for (let k = 0; k < 9; k++) Q[i * 9 + k] = mesh.n[a + k]; M[i] = mesh.m[t]; K[i] = mesh.t[t]; S[i] = mesh.part[t]; }
  return { N, T, Q, M, K, S };
}

/** `scene`: { tree, materials, camera, lamps, high, low, water }. Returns a function that works out one point of the picture. */
export function painter({ tree, materials, lamps = [], high, low, sky = 1, reach = 1e9 }, seed) {
  const { N, T, Q, M, K, S } = tree; const stack = new Int32Array(96); let hit = -1, far = 0, hu = 0, hv = 0;
  let s = (seed * 2654435761) >>> 0 || 1; const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  /** `only`: rays from the eye see one part of the model; those that carry light see all of it. */
  const cast = (ox, oy, oz, dx, dy, dz, max, any, only = -1) => {
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let top = 0, node = 0; hit = -1; far = max;
    for (;;) {
      const a = node * NODE; const x0 = (N[a] - ox) * ix, x1 = (N[a + 3] - ox) * ix, y0 = (N[a + 1] - oy) * iy, y1 = (N[a + 4] - oy) * iy, z0 = (N[a + 2] - oz) * iz, z1 = (N[a + 5] - oz) * iz;
      const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), end = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), far);
      if (near <= end) {
        const many = N[a + 7];
        if (many) {
          const from = N[a + 6]; for (let i = from; i < from + many; i++) {
            if (only >= 0 && S[i] !== only) continue; const b = i * 9, e1x = T[b + 3], e1y = T[b + 4], e1z = T[b + 5], e2x = T[b + 6], e2y = T[b + 7], e2z = T[b + 8]; const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det > -1e-12 && det < 1e-12) continue;
            const inv = 1 / det, tx = ox - T[b], ty = oy - T[b + 1], tz = oz - T[b + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue; const t = (e2x * qx + e2y * qy + e2z * qz) * inv; if (t > 1e-4 && t < far) { far = t; hit = i; hu = u; hv = v; if (any) return true; }
          }
        } else { const d = N[a + 6] | 0; stack[top++] = d; node = node + 1; continue; }
      }
      if (!top) break; node = stack[--top];
    }
    return hit >= 0;
  };
  const about = (d, k) => { const x = d[0] + (rnd() + rnd() - 1) * k, y = d[1] + (rnd() + rnd() - 1) * k, z = d[2] + (rnd() + rnd() - 1) * k, l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
  const open = (x, y, z, d) => !cast(x, y, z, d[0], d[1], d[2], reach, true);
  /** What reaches the eye along a ray: [high, low, sky, lamps, the sky seen in water]. */
  const out = new Float64Array(5), hue = new Float64Array(3);
  const look = (ox, oy, oz, dx, dy, dz, depth, weight, only, tinted) => {
    if (!cast(ox, oy, oz, dx, dy, dz, 1e9, false, only)) { if (depth) out[2] += weight * sky * (0.75 + 0.35 * Math.max(0, dy)); return false; }
    const i = hit, t = far, u = hu, v = hv, b = i * 9, w = 1 - u - v, x = ox + dx * t, y = oy + dy * t, z = oz + dz * t; const mat = materials[M[i]];
    let nx = Q[b] * w + Q[b + 3] * u + Q[b + 6] * v, ny = Q[b + 1] * w + Q[b + 4] * u + Q[b + 7] * v, nz = Q[b + 2] * w + Q[b + 5] * u + Q[b + 8] * v; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl; if (nx * dx + ny * dy + nz * dz > 0) { nx = -nx; ny = -ny; nz = -nz; }
    if (!depth && mat.fade && rnd() > mat.fade(x, z, noise, dx / -dz * 396)) return false;
    const e = 2e-3 + t * 2e-5;
    if (mat.water && depth < 2) {
      // Small waves, longer toward us than across.
      const rx = (rnd() + rnd() - 1) * 0.012, rz = (rnd() + rnd() - 1) * mat.water; let qx = rx, qy = 1, qz = rz; const ql = Math.hypot(qx, qy, qz); qx /= ql; qy /= ql; qz /= ql; const c = -(dx * qx + dy * qy + dz * qz), F = 0.04 + 0.96 * (1 - Math.max(0, c)) ** 5, fx = dx + 2 * c * qx, fy = Math.abs(dy + 2 * c * qy) + 1e-4, fz = dz + 2 * c * qz;
      if (tinted) { hue[0] += weight * 0.75; hue[1] += weight * 0.92; hue[2] += weight; }
      // Water that runs down a slope breaks into a thousand small faces: it shows the open sky, and glitters where the sun reaches it.
      if (mat.bright) { const lively = 0.72 + 0.5 * noise(x * 2.3, z * 0.9); out[4] += weight * mat.bright * lively; if (open(x, y + e, z, about(high, 0.02))) out[0] += weight * 0.12 * lively; if (open(x, y + e, z, about(low, 0.035))) out[1] += weight * 0.1 * lively; return true; }
      out[2] += weight * (1 - F) * 0.07; out[0] += weight * (1 - F) * 0.03; if (!cast(x, y + e, z, fx, fy, fz, 1e9, false)) out[4] += weight * F; else look(x, y + e, z, fx, fy, fz, 2, weight * F, -1, false); return true;
    }
    let shade = K[i]; if (mat.stain) shade *= mat.stain(x, y, z, nx, ny, nz, noise); const A = mat.luma * shade;
    if (tinted) { const m = mat.rgb; hue[0] += weight * m[0]; hue[1] += weight * m[1]; hue[2] += weight * m[2]; }
    if (mat.glow) out[3] += weight * (typeof mat.glow === "function" ? mat.glow(x, y, z) : mat.glow);
    const thin = mat.thin || 0;
    for (const [c, L, soft] of [[0, high, 0.02], [1, low, 0.035]]) { const k = nx * L[0] + ny * L[1] + nz * L[2], got = k > 0 ? k : -k * thin; if (got <= 0) continue; const s1 = k > 0 ? 1 : -1; if (!open(x + nx * e * s1, y + ny * e * s1, z + nz * e * s1, about(L, soft))) continue; let r = A * got; if (mat.gloss && k > 0) { const hx = L[0] - dx, hy = L[1] - dy, hz = L[2] - dz, hl = Math.hypot(hx, hy, hz); r += mat.gloss * Math.pow(Math.max(0, (nx * hx + ny * hy + nz * hz) / hl), mat.tight || 30); } out[c] += weight * r; }
    if (lamps.length) {
      let sum = 0; const n = lamps.length; for (let j = 0; j < n; j++) { const l = lamps[j], ax = l.at[0] - x, ay = l.at[1] - y, az = l.at[2] - z, dd = ax * ax + ay * ay + az * az; const k = (ax * nx + ay * ny + az * nz) / Math.sqrt(dd); l.q = (l.power / (dd + l.r * l.r)) * Math.max(k, thin ? -k * thin : 0, 0); sum += l.q; }
      if (sum > 1e-7) { let pick = rnd() * sum, j = 0; while (j < n - 1 && (pick -= lamps[j].q) > 0) j++; const l = lamps[j]; let ax = l.at[0] + (rnd() - 0.5) * l.r * 2 - x, ay = l.at[1] + (rnd() - 0.5) * l.r * 2 - y, az = l.at[2] + (rnd() - 0.5) * l.r * 2 - z; const d = Math.hypot(ax, ay, az); ax /= d; ay /= d; az /= d; const s1 = ax * nx + ay * ny + az * nz > 0 ? 1 : -1; if (!cast(x + nx * e * s1, y + ny * e * s1, z + nz * e * s1, ax, ay, az, d - l.r * 1.5 - 0.02, true)) out[3] += weight * A * sum; }
    }
    if (depth >= 2) { out[2] += weight * A * 0.25 * sky; return true; }
    // One ray into the open half of the world: the sky, or the light other things give back.
    const back = thin && rnd() < thin / (1 + thin); const sx = back ? -1 : 1, r1 = rnd(), r2 = rnd() * 6.283185307, r = Math.sqrt(r1), h = Math.sqrt(1 - r1), ax = Math.cos(r2) * r, ay = Math.sin(r2) * r; const mx = nx * sx, my = ny * sx, mz = nz * sx, sg = mz >= 0 ? 1 : -1, qa = -1 / (sg + mz), qb = mx * my * qa;
    const wx = ax * (1 + sg * mx * mx * qa) + ay * qb + h * mx, wy = ax * sg * qb + ay * (sg + my * my * qa) + h * my, wz = -ax * sg * mx - ay * my + h * mz; look(x + mx * e, y + my * e, z + mz * e, wx, wy, wz, depth + 1, weight * A * (1 + thin * 0.6), -1, false);
    return true;
  };
  /** Which part a ray meets first. */
  const first = (o, d) => (cast(o[0], o[1], o[2], d[0], d[1], d[2], 1e9, false) ? S[hit] : -1);
  return { rnd, out, hue, look, first };
}
