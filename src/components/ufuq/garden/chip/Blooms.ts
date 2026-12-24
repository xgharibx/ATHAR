/**
 * The field's flowers on the graphics chip (flowerField.ts): every flower of the day after the
 * first fifty, out to the hills. Each is sent there once, when it is planted, and then sways
 * with its row and opens by itself. So the thousandth costs the page as little as the first.
 */
import { clamp, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import type { Picture } from "@/components/ufuq/garden/canvasKit";
import type { Place, Sheets } from "@/components/ufuq/garden/chip/Sheets";
import { Air, AIR_SHADER, type AirRow } from "@/components/ufuq/garden/chip/air";
import type { Brush } from "@/components/ufuq/garden/chip/Brush";
import { Layout, Recipe } from "@/components/ufuq/garden/chip/programs";

/**
 * `a`: its root, and how far this point lies from it. `b`: how far from its flower's heart, and
 * when it began to open. `c`: where on the sheet. `d`: its colour.
 */
const VERTEX = `precision highp float;
attribute vec4 a, d;
attribute vec3 b;
attribute vec2 c;
uniform vec2 size, now;
varying vec2 at;
varying vec4 colour;
${AIR_SHADER}
void main() {
  float age = now.x - b.z, u = clamp(age / now.y, 0.0, 1.0), left = 1.0 - u;
  // It swells a little past its size, and settles.
  float open = u < 1.0 ? 1.0 - left * left * left * (1.0 - u * 0.2) + 0.12 * sin(u * 3.14159) : 1.0;
  vec2 wind = airAt(a.x), up = a.zw * mix(0.4, 1.0, open) + b.xy * open;
  float lean = clamp(wind.x, -1.5, 1.5) * 0.2 + sin(now.x * 2.6 + a.x * 0.9 + a.y) * 0.022 * (0.4 + wind.y);
  vec2 p = a.xy + up - vec2(up.y * lean, 0.0);
  at = c;
  colour = d;
  gl_Position = age > 0.0 ? vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FRAGMENT = `precision highp float;
uniform sampler2D image;
varying vec2 at;
varying vec4 colour;
void main() { gl_FragColor = texture2D(image, at) * colour; }`;
const BYTES = 36;
/** Pieces a bed has room for at first; it grows. */
const ROOM = 64;
/** Straight pieces in a curved stem. */
const STEPS = 3;

export type Bloom = {
  x: number;
  y: number;
  /** Seconds on the garden's clock when it began to open. */
  born: number;
  head: { image: Picture; ax: number; ay: number; w: number; h: number; x: number; y: number; turn: number; scale: number };
  /** Lines from its root: a stem and leaves, each by three points that shape a curve. */
  lines: Array<readonly [number, number, number, number, number, number]>;
  width: number;
  stem: Rgb;
  /** A dab of its colour, where it is too far to see its petals. */
  dab: { rx: number; ry: number; colour: Rgb; a: number } | null;
};

type Bed = { texture: WebGLTexture; buffer: WebGLBuffer; layout: Layout; bytes: ArrayBuffer; n: number; sent: number };

export class Blooms {
  private readonly recipe: Recipe;
  private readonly corners: WebGLBuffer;
  private readonly air: Air;
  private room = 0;
  private heard = -1;

  constructor(private readonly gl: WebGLRenderingContext, private readonly sheets: Sheets, column: number, edge: number) {
    this.recipe = new Recipe(gl, VERTEX, FRAGMENT, ["a", "b", "c", "d"]);
    this.corners = gl.createBuffer()!;
    this.air = new Air(gl, column, edge);
  }

  prepare() {
    void this.recipe.ready;
  }

  /** The flowers under one light, row by row. */
  bed(): FlowerBed {
    return new FlowerBed(this);
  }

  /** @internal */
  placeOf(image: Picture) {
    return this.sheets.of(image);
  }
  /** @internal */
  newBed(texture: WebGLTexture): Bed {
    const { gl } = this;
    const buffer = gl.createBuffer()!;
    const layout = new Layout(gl, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.corners);
      for (const [i, many, type, from] of [[0, 4, gl.FLOAT, 0], [1, 3, gl.FLOAT, 16], [2, 2, gl.UNSIGNED_SHORT, 28], [3, 4, gl.UNSIGNED_BYTE, 32]] as const) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, many, type, type !== gl.FLOAT, BYTES, from);
      }
    });
    return { texture, buffer, layout, bytes: new ArrayBuffer(ROOM * 4 * BYTES), n: 0, sent: 0 };
  }
  /** @internal */
  letGo(bed: Bed) {
    bed.layout.drop();
    this.gl.deleteBuffer(bed.buffer);
  }

  /** @internal */
  show(bed: Bed, row: AirRow, page: Brush, time: number, opens: number) {
    const { gl } = this;
    if (!bed.n) return;
    const { program, un } = this.recipe.ready;
    gl.useProgram(program);
    if (this.heard !== page.picture) {
      this.heard = page.picture;
      gl.uniform2f(un.size!, page.w, page.h);
      gl.uniform2f(un.now!, time, opens);
      gl.uniform1i(un.image!, 0);
    }
    this.air.tell(un, row);
    gl.bindTexture(gl.TEXTURE_2D, bed.texture);
    bed.layout.use();
    const pieces = bed.n / 4;
    if (bed.sent !== bed.n) {
      bed.sent = bed.n;
      gl.bindBuffer(gl.ARRAY_BUFFER, bed.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bed.bytes, 0, bed.n * BYTES), gl.STATIC_DRAW);
      if (pieces > this.room) {
        // The order of the corners is the same for every piece, so one list serves every bed.
        this.room = Math.min(16383, Math.max(1024, pieces * 2));
        const order = new Uint16Array(this.room * 6);
        for (let i = 0; i < this.room; i++) order.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
      }
    }
    gl.drawElements(gl.TRIANGLES, Math.min(pieces, this.room) * 6, gl.UNSIGNED_SHORT, 0);
  }

  destroy() {
    this.gl.deleteBuffer(this.corners);
  }
}

/** The flowers of the field under one light. */
export class FlowerBed {
  /** By row, then by the sheet their pieces lie on: as a rule one. */
  private readonly rows = new Map<number, Bed[]>();
  /** Its own, so that they lie on the sheets of this light, beside its flowers. */
  private readonly line = stroke();
  private readonly spot = spot();

  constructor(private readonly on: Blooms) {}

  plant(r: number, f: Bloom) {
    const head = this.on.placeOf(f.head.image);
    const line = this.on.placeOf(this.line);
    const on = (place: Place) => new Writer(this.bedOf(r, place.sheet.texture), f.x, f.y, f.born);
    const [sr, sg, sb] = f.stem;
    const stem = on(line);
    for (const [x0, y0, x1, y1, x2, y2] of f.lines) {
      let px = x0;
      let py = y0;
      for (let i = 1; i <= STEPS; i++) {
        const t = i / STEPS;
        const s = 1 - t;
        const x = s * s * x0 + 2 * s * t * x1 + t * t * x2;
        const y = s * s * y0 + 2 * s * t * y1 + t * t * y2;
        const long = Math.hypot(x - px, y - py) || 1;
        const nx = (-(y - py) / long) * f.width;
        const ny = ((x - px) / long) * f.width;
        stem.four(line, [px - nx, py - ny, px + nx, py + ny, x - nx, y - ny, x + nx, y + ny], false, sr, sg, sb, 255);
        px = x;
        py = y;
      }
    }
    const { ax, ay, w, h, x, y, turn, scale } = f.head;
    const cos = Math.cos(turn) * scale;
    const sin = Math.sin(turn) * scale;
    const at = (u: number, v: number) => [u * cos - v * sin, u * sin + v * cos] as const;
    const petals = on(head);
    petals.heart(x, y);
    petals.four(head, [...at(-ax, -ay), ...at(w - ax, -ay), ...at(-ax, h - ay), ...at(w - ax, h - ay)], true, 255, 255, 255, 255);
    if (f.dab) {
      const { rx, ry, colour, a } = f.dab;
      const c = colour.map((v) => clamp(v, 0, 255) * a) as Rgb;
      const [X, Y] = [rx * 1.3, ry * 1.3];
      const spot = this.on.placeOf(this.spot);
      const dab = on(spot);
      dab.heart(x, y);
      dab.four(spot, [-X, -Y - 0.3, X, -Y - 0.3, -X, Y - 0.3, X, Y - 0.3], true, c[0], c[1], c[2], a * 255);
    }
  }

  /** The flowers rooted just behind this row of the grass. */
  draw(r: number, row: AirRow, page: Brush, time: number, opens: number) {
    for (const bed of this.rows.get(r) ?? []) this.on.show(bed, row, page, time, opens);
  }

  has(r: number) {
    return this.rows.has(r);
  }

  destroy() {
    for (const beds of this.rows.values()) for (const bed of beds) this.on.letGo(bed);
    this.rows.clear();
  }

  private bedOf(r: number, texture: WebGLTexture): Bed {
    let beds = this.rows.get(r);
    if (!beds) this.rows.set(r, (beds = []));
    let bed = beds.find((b) => b.texture === texture);
    if (!bed) beds.push((bed = this.on.newBed(texture)));
    return bed;
  }
}

/** Writes a flower's pieces into its bed, which grows as it must. */
class Writer {
  private hx = 0;
  private hy = 0;

  constructor(private readonly bed: Bed, private readonly x: number, private readonly y: number, private readonly born: number) {}

  /** Where the flower's heart is, from its root: what follows opens round it. */
  heart(x: number, y: number) {
    this.hx = x;
    this.hy = y;
  }

  four(place: Place, at: readonly number[], round: boolean, r: number, g: number, b: number, a: number) {
    const { bed } = this;
    if ((bed.n + 4) * BYTES > bed.bytes.byteLength) {
      const more = new ArrayBuffer(bed.bytes.byteLength * 2);
      new Uint8Array(more).set(new Uint8Array(bed.bytes));
      bed.bytes = more;
    }
    const v = new DataView(bed.bytes);
    for (let i = 0; i < 4; i++) {
      const o = (bed.n + i) * BYTES;
      const x = at[i * 2]!;
      const y = at[i * 2 + 1]!;
      const numbers = [this.x, this.y, round ? this.hx : x, round ? this.hy : y, round ? x : 0, round ? y : 0, this.born];
      numbers.forEach((n, j) => v.setFloat32(o + j * 4, n, true));
      v.setUint16(o + 28, ((place.x + (i % 2) * place.w) / place.sheet.w) * 65535, true);
      v.setUint16(o + 30, ((place.y + (i >> 1) * place.h) / place.sheet.h) * 65535, true);
      [r, g, b, a].forEach((c, j) => v.setUint8(o + 32 + j, Math.round(clamp(c, 0, 255))));
    }
    bed.n += 4;
  }
}

/** A thin line seen across: clear at both edges. */
function stroke(): Picture {
  return white(8, 4, (x) => Math.sin(((x + 0.5) / 8) * Math.PI) ** 0.7);
}
/** A small soft spot. */
function spot(): Picture {
  return white(10, 10, (x, y) => clamp((0.77 - Math.hypot(x - 4.5, y - 4.5) / 5) * 4 + 0.5));
}
function white(w: number, h: number, f: (x: number, y: number) => number): Picture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) return canvas;
  const image = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) image.data.set([255, 255, 255, f(x, y) * 255], (y * w + x) * 4);
  g.putImageData(image, 0, 0);
  return canvas;
}
