/**
 * Makes the garden's pictures: node tools/garden-models/render.mjs <folder> [model …] [--fine]
 * For each model it writes a grey PNG with its lights one under another, a small colour PNG, and where each part lies (JSON).
 * pack.html turns the PNGs into the WebP the app ships (src/assets/garden).
 */
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { cpus } from "node:os";
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { painter, plant } from "./tracer.mjs";

const MODELS = { hill: "./hill.mjs", bostan: "./bostan.mjs", trees: "./trees.mjs", palm: "./palm.mjs", pomegranate: "./pomegranate.mjs", cypress: "./cypress.mjs" };
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const ready = (materials) => materials.map((m) => { const top = Math.max(...m.rgb); return { ...m, luma: luma(m.rgb), rgb: m.rgb.map((v) => v / top) }; });

if (!isMainThread) {
  const { model, tree, view, samples, seed } = workerData; const scene = await import(model); const world = scene.world();
  const { rnd, out, hue, look, first } = painter({ ...world, tree, materials: ready(world.materials) }, seed); const side = Math.round(Math.sqrt(samples));
  parentPort.on("message", ({ y, part, w, x0, y0 }) => {
    const row = new Float32Array(w * 9);
    for (let i = 0; i < w; i++) {
      let seen = 0; out.fill(0); hue.fill(0);
      for (let a = 0; a < side; a++) for (let b = 0; b < side; b++) { const [o, d] = view.long ? [[(x0 + i + (a + rnd()) / side) / view.scale + view.left, view.top - (y0 + y + (b + rnd()) / side) / view.scale, 1000], [0, 0, -1]] : (() => { const px = (x0 + i + (a + rnd()) / side) / view.scale + view.left, py = view.top - (y0 + y + (b + rnd()) / side) / view.scale, l = Math.hypot(px, py, view.f); return [view.eye, [px / l, py / l, -view.f / l]]; })(); if (part >= 0 && scene.parts[part]?.among && first(o, d) !== part) continue; if (look(o[0], o[1], o[2], d[0], d[1], d[2], 0, 1, part, true)) seen++; }
      const n = side * side, k = i * 9; row[k] = seen / n; const s = seen || 1; for (let c = 0; c < 5; c++) row[k + 1 + c] = out[c] / s; for (let c = 0; c < 3; c++) row[k + 6 + c] = hue[c] / s;
    }
    parentPort.postMessage({ y, row }, [row.buffer]);
  });
  parentPort.postMessage("ready");
} else await main();

function png(w, h, channels, data) {
  const crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (name, body) => { const b = Buffer.concat([Buffer.from(name), body]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(body.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = channels === 1 ? 0 : 2; const raw = Buffer.alloc((w * channels + 1) * h); for (let y = 0; y < h; y++) Buffer.from(data.buffer, data.byteOffset + y * w * channels, w * channels).copy(raw, y * (w * channels + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

async function main() {
  const [folder = "out", ...rest] = process.argv.slice(2), fine = rest.includes("--fine"), names = rest.filter((n) => MODELS[n]); mkdirSync(folder, { recursive: true });
  for (const name of names.length ? names : Object.keys(MODELS)) {
    const model = new URL(MODELS[name], import.meta.url).href, scene = await import(model), t0 = performance.now(), mesh = scene.build(), tree = plant(mesh), { view, parts, panels } = scene, samples = fine ? scene.samples ?? 196 : 49; console.log(`${name}: ${mesh.count} triangles, ready in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    const jobs = []; const pictures = parts.map((part, i) => {
      // Only where this part is, with a little room.
      let [l, t, r, b] = [view.left, view.top, view.right, view.bottom]; if (view.long && parts.length > 1) { let q = [1e9, -1e9, -1e9, 1e9]; for (let k = 0; k < mesh.count; k++) if (mesh.part[k] === i) for (let v = 0; v < 3; v++) { const x = mesh.p[k * 9 + v * 3], y = mesh.p[k * 9 + v * 3 + 1]; q = [Math.min(q[0], x), Math.max(q[1], y), Math.max(q[2], x), Math.min(q[3], y)]; } [l, t, r, b] = [Math.max(l, q[0] - 2), Math.min(t, q[1] + 2), Math.min(r, q[2] + 2), Math.max(b, q[3] - 2)]; } const x0 = Math.floor((l - view.left) * view.scale), y0 = Math.floor((view.top - t) * view.scale), w = Math.ceil((r - l) * view.scale), h = Math.ceil((t - b) * view.scale); for (let y = 0; y < h; y++) jobs.push({ i, y, part: part.layer ?? (parts.length > 1 ? i : -1), w, x0, y0 }); return { w, h, x0, y0, data: new Float32Array(w * h * 9) }; });
    let next = 0, left = jobs.length; const count = Math.max(1, cpus().length - 3);
    await new Promise((done, fail) => { for (let k = 0; k < count; k++) { const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { model, tree, view, samples, seed: k + 1 } }); let job = null; const give = () => { job = jobs[next++]; if (job) worker.postMessage(job); else worker.terminate(); }; worker.on("error", fail); worker.on("message", (m) => { if (m !== "ready") { const q = pictures[job.i]; q.data.set(m.row, m.y * q.w * 9); if (!--left) done(); } give(); }); } });
    // Each part cut to what is seen of it, and all laid on one sheet: a column of lights for each.
    const cut = pictures.map((q) => { let a = q.w, b = q.h, c = 0, d = 0; for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) if (q.data[(y * q.w + x) * 9] > 0.004) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } return { q, x: a, y: b, w: Math.max(1, c - a + 1), h: Math.max(1, d - b + 1) }; });
    const places = [], order = cut.map((_, i) => i).sort((i, j) => cut[j].h - cut[i].h), wide = Math.max(scene.sheet ?? 0, ...cut.map((c) => c.w)); let x = 0, y = 0, shelf = 0; for (const i of order) { const c = cut[i]; if (x + c.w > wide) { x = 0; y += shelf + 2; shelf = 0; } places[i] = { x, y }; x += c.w + 2; shelf = Math.max(shelf, c.h); } const W = wide, H = y + shelf;
    const grey = new Uint8Array(W * H * panels.length), colour = new Uint8Array(Math.ceil(W / 2) * Math.ceil(H / 2) * 3), sum = new Float32Array(Math.ceil(W / 2) * Math.ceil(H / 2) * 4), hw = Math.ceil(W / 2);
    cut.forEach((c, i) => { for (let v = 0; v < c.h; v++) for (let u = 0; u < c.w; u++) { const from = ((v + c.y) * c.q.w + u + c.x) * 9, X = places[i].x + u, Y = places[i].y + v; panels.forEach(([channel, most], k) => { const value = c.q.data[from + channel]; grey[(Y + k * H) * W + X] = channel ? Math.round(255 * Math.min(1, value / most) ** (1 / 2.2)) : Math.round(255 * value); }); const o = ((Y >> 1) * hw + (X >> 1)) * 4, a = c.q.data[from]; for (let k = 0; k < 3; k++) sum[o + k] += c.q.data[from + 6 + k] * a; sum[o + 3] += a; } });
    // Colour runs on past the edges, so none of the empty ground bleeds into them.
    for (let pass = 0; pass < 6; pass++) { const old = sum.slice(); for (let v = 0; v < Math.ceil(H / 2); v++) for (let u = 0; u < hw; u++) { const o = (v * hw + u) * 4; if (old[o + 3] > 0) continue; for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = u + du, b = v + dv; if (a < 0 || b < 0 || a >= hw || b >= Math.ceil(H / 2)) continue; const p = (b * hw + a) * 4; if (old[p + 3] > 0) for (let k = 0; k < 4; k++) sum[o + k] += old[p + k] * 0.25; } } }
    for (let i = 0; i < sum.length / 4; i++) for (let k = 0; k < 3; k++) colour[i * 3 + k] = Math.round(255 * Math.min(1, sum[i * 4 + 3] ? sum[i * 4 + k] / sum[i * 4 + 3] : 0.7) ** (1 / 2.2));
    writeFileSync(`${folder}/${name}.png`, png(W, H * panels.length, 1, grey)); writeFileSync(`${folder}/${name}-colour.png`, png(hw, Math.ceil(H / 2), 3, colour));
    writeFileSync(`${folder}/${name}.json`, JSON.stringify({ w: W, h: H, scale: view.scale, panels: panels.map((p) => p[1]), parts: cut.map((c, i) => ({ name: parts[i].name, x: places[i].x, y: places[i].y, w: c.w, h: c.h, ax: Math.round((((parts[i].at ?? 0) - view.left) * view.scale - c.q.x0 - c.x) * 10) / 10, ay: Math.round((view.top * view.scale - c.q.y0 - c.y) * 10) / 10, ...parts[i].keep })), ...scene.also?.() }));
    console.log(`${name}: ${W} × ${H}, ${parts.length} part(s), done in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  }
}
