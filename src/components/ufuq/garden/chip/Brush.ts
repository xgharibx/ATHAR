/**
 * A brush for the graphics chip. It knows the few words of a canvas that the garden uses
 * (pen.ts), but what it lays down is not drawn there and then: everything in one picture is
 * gathered into a single list of small four-cornered pieces and sent to the chip in one go.
 * What held phones up was never the garden's size, but being asked for it a thousand times.
 */
import type { Picture } from "@/components/ufuq/garden/canvasKit";
import type { Pen } from "@/components/ufuq/garden/pen";
import { clamp, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import type { Place, Sheets } from "@/components/ufuq/garden/chip/Sheets";
import { Layout, Recipe } from "@/components/ufuq/garden/chip/programs";

const VERTEX = `precision highp float;
attribute vec2 a, b;
attribute vec4 c;
uniform vec2 size;
varying vec2 at;
varying vec4 colour;
void main() {
  at = b;
  colour = c;
  gl_Position = vec4(a.x / size.x * 2.0 - 1.0, 1.0 - a.y / size.y * 2.0, 0.0, 1.0);
}`;
/** `at` counts in fine steps: on a sheet this wide short numbers would make the images tremble. */
const FRAGMENT = `precision highp float;
uniform sampler2D image;
varying vec2 at;
varying vec4 colour;
void main() { gl_FragColor = texture2D(image, at) * colour; }`;

/** Pieces in one picture. The fullest garden has about a thousand. */
const MOST = 8000;
/** Two places (where on the screen, where on the sheet) and a colour. */
const BYTES = 16;
/** How soft a line's edge is, whatever its width: this picture has every width up to the widest, from top to bottom. */
const EDGE = 32;
const WIDEST = 16;

/** What is laid down, in order: pieces of one sheet, or something with a program of its own. */
type Run = { texture: WebGLTexture; from: number; to: number } | { draw: () => void };

export class Brush implements Pen {
  globalAlpha = 1;
  globalCompositeOperation: GlobalCompositeOperation = "source-over";
  private a = 1;
  private b = 0;
  private c = 0;
  private d = 1;
  private e = 0;
  private f = 0;
  private readonly kept: Array<[number, number, number, number, number, number, number, GlobalCompositeOperation]> = [];
  private readonly bytes = new ArrayBuffer(MOST * 4 * BYTES);
  private readonly where = new Float32Array(this.bytes);
  private readonly on = new Uint16Array(this.bytes);
  private readonly tint = new Uint8Array(this.bytes);
  private readonly corners: WebGLBuffer;
  private readonly order: WebGLBuffer;
  private readonly recipe: Recipe;
  private runs: Run[] = [];
  private n = 0;
  /** Which picture this is, for programs that need telling only once in each. */
  picture = 0;
  private heard = -1;
  private spot: Picture | null = null;
  private edge: Picture | null = null;
  /** Points of the screen to one of the page. */
  dpr = 1;
  w = 1;
  h = 1;

  constructor(private readonly gl: WebGLRenderingContext, readonly sheets: Sheets) {
    this.recipe = new Recipe(gl, VERTEX, FRAGMENT, ["a", "b", "c"]);
    this.corners = gl.createBuffer()!;
    this.order = gl.createBuffer()!;
    const order = new Uint16Array(MOST * 6);
    for (let i = 0; i < MOST; i++) order.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.order);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
  }

  /** Throws where this chip cannot run it. */
  prepare() {
    void this.recipe.ready;
  }

  /* ── The words of a canvas ──────────────────────────────────────── */

  save() {
    this.kept.push([this.a, this.b, this.c, this.d, this.e, this.f, this.globalAlpha, this.globalCompositeOperation]);
  }

  restore() {
    const k = this.kept.pop();
    if (k) [this.a, this.b, this.c, this.d, this.e, this.f, this.globalAlpha, this.globalCompositeOperation] = k;
  }

  translate(x: number, y: number) {
    this.e += this.a * x + this.c * y;
    this.f += this.b * x + this.d * y;
  }

  rotate(angle: number) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.transform(cos, sin, -sin, cos, 0, 0);
  }

  scale(x: number, y: number) {
    this.a *= x;
    this.b *= x;
    this.c *= y;
    this.d *= y;
  }

  transform(a: number, b: number, c: number, d: number, e: number, f: number) {
    const { a: A, b: B, c: C, d: D } = this;
    this.a = A * a + C * b;
    this.b = B * a + D * b;
    this.c = A * c + C * d;
    this.d = B * c + D * d;
    this.e += A * e + C * f;
    this.f += B * e + D * f;
  }

  drawImage(image: CanvasImageSource, a: number, b: number, c: number, d: number, x?: number, y?: number, w?: number, h?: number) {
    const place = this.sheets.of(image as Picture);
    if (x === undefined) this.piece(place, 0, 0, place.w, place.h, a, b, c, d);
    else this.piece(place, a, b, c, d, x, y!, w!, h!);
  }

  /* ── Its own ────────────────────────────────────────────────────── */

  /** A piece of an image that is on the chip already. */
  piece(place: Place, sx: number, sy: number, sw: number, sh: number, x: number, y: number, w: number, h: number) {
    const v = Math.round(clamp(this.globalAlpha) * 255);
    if (!v) return;
    this.four(place, sx, sy, sx + sw, sy + sh, x, y, x + w, y, x, y + h, x + w, y + h, v, v, v, v);
  }

  /** An image in this colour: white in it is the colour itself. */
  tinted(image: Picture, colour: Rgb, x: number, y: number, w: number, h: number) {
    const place = this.sheets.of(image);
    const [r, g, b, a] = this.coloured(colour, 1);
    if (r + g + b + a) this.four(place, 0, 0, place.w, place.h, x, y, x + w, y, x, y + h, x + w, y + h, r, g, b, a);
  }

  /** A small round spot of one colour. */
  dot(x: number, y: number, rx: number, ry: number, colour: Rgb) {
    const place = this.sheets.of((this.spot ??= paintSpot()));
    // Its soft edge lies half a point of the screen outside it, as a drawn one's does.
    const px = 0.5 / this.dpr;
    const X = (rx + px) * SPOT_REACH;
    const Y = (ry + px) * SPOT_REACH;
    const [r, g, b, a] = this.coloured(colour, 1);
    if (r + g + b + a) this.four(place, 0, 0, place.w, place.h, x - X, y - Y, x + X, y - Y, x - X, y + Y, x + X, y + Y, r, g, b, a);
  }

  /** A line of one width, smooth through these points. */
  line(X: readonly number[], Y: readonly number[], width: number, colour: Rgb, alpha = 1) {
    const [r, g, b, a] = this.coloured(colour, alpha);
    this.ribbon(X, Y, () => width, () => [r, g, b, a]);
  }

  /**
   * A band along these points, `width` and `colour` given for each: a stem, a wing, a sunbeam. Both edges are softened by
   * the chip, one point of the screen wide.
   */
  ribbon(X: readonly number[], Y: readonly number[], width: (i: number) => number, colour: (i: number) => readonly [number, number, number, number]) {
    const place = this.sheets.of((this.edge ??= paintEdge()));
    const n = X.length;
    const scale = Math.sqrt(Math.abs(this.a * this.d - this.b * this.c)) * this.dpr;
    let was: { lx: number; ly: number; rx: number; ry: number; v: number; c: readonly [number, number, number, number] } | null = null;
    for (let i = 0; i < n; i++) {
      const p = Math.max(0, i - 1);
      const q = Math.min(n - 1, i + 1);
      const dx = X[q]! - X[p]!;
      const dy = Y[q]! - Y[p]!;
      const long = Math.hypot(dx, dy) || 1;
      const w = width(i);
      const half = (w + 1 / scale) / 2;
      const nx = (-dy / long) * half;
      const ny = (dx / long) * half;
      const now = { lx: X[i]! - nx, ly: Y[i]! - ny, rx: X[i]! + nx, ry: Y[i]! + ny, v: clamp((w * scale) / WIDEST) * (EDGE - 1) + 0.5, c: colour(i) };
      if (was && (was.c[3] || now.c[3] || now.c[0] || was.c[0])) {
        const at = this.four(place, 0.5, was.v, EDGE - 0.5, now.v, was.lx, was.ly, was.rx, was.ry, now.lx, now.ly, now.rx, now.ry, ...was.c);
        // The far two corners have a colour of their own.
        if (at >= 0) for (const k of [2, 3]) this.tint.set(now.c, (at + k) * BYTES + 12);
      }
      was = now;
    }
  }

  /** A colour as the chip takes it: dimmed by how clear it is, with this brush's own strength in it. */
  coloured(c: Rgb, alpha: number): [number, number, number, number] {
    const a = clamp(this.globalAlpha * alpha);
    const add = this.globalCompositeOperation === "lighter";
    return [Math.round(clamp(c[0], 0, 255) * a), Math.round(clamp(c[1], 0, 255) * a), Math.round(clamp(c[2], 0, 255) * a), add ? 0 : Math.round(a * 255)];
  }

  /** Something with a program of its own, in its turn among the rest. */
  then(draw: () => void) {
    this.runs.push({ draw });
  }

  /** Four corners of a sheet, on four corners of the page. Returns the first one's number, or −1 where the picture is full. */
  private four(
    place: Place, sx: number, sy: number, tx: number, ty: number,
    x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number,
    r: number, g: number, b: number, alpha: number,
  ): number {
    if (this.n >= MOST * 4) return -1;
    const { sheet } = place;
    const last = this.runs[this.runs.length - 1];
    if (last && "to" in last && last.texture === sheet.texture) last.to = this.n + 4;
    else this.runs.push({ texture: sheet.texture, from: this.n, to: this.n + 4 });
    // Light added to what is there is a colour with nothing of its own behind it.
    const a = this.globalCompositeOperation === "lighter" ? 0 : alpha;
    const l = ((place.x + sx) / sheet.w) * 65535;
    const t = ((place.y + sy) / sheet.h) * 65535;
    const rr = ((place.x + tx) / sheet.w) * 65535;
    const bb = ((place.y + ty) / sheet.h) * 65535;
    this.corner(x0, y0, l, t, r, g, b, a);
    this.corner(x1, y1, rr, t, r, g, b, a);
    this.corner(x2, y2, l, bb, r, g, b, a);
    this.corner(x3, y3, rr, bb, r, g, b, a);
    return this.n - 4;
  }

  private corner(x: number, y: number, u: number, v: number, r: number, g: number, b: number, a: number) {
    const i = this.n++;
    const { where, on, tint } = this;
    where[i * 4] = this.a * x + this.c * y + this.e;
    where[i * 4 + 1] = this.b * x + this.d * y + this.f;
    on[i * 8 + 4] = u;
    on[i * 8 + 5] = v;
    const t = i * BYTES + 12;
    tint[t] = r;
    tint[t + 1] = g;
    tint[t + 2] = b;
    tint[t + 3] = a;
  }

  /* ── One picture ────────────────────────────────────────────────── */

  /** Begin a picture of this size. */
  begin(w: number, h: number, dpr: number) {
    Object.assign(this, { w, h, dpr, a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, n: 0, globalAlpha: 1, globalCompositeOperation: "source-over" });
    this.runs = [];
    this.kept.length = 0;
  }

  /** All of it goes to the chip, over what is there. */
  end() {
    const { gl, runs, n } = this;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (n) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
      gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(this.bytes, 0, n * BYTES), gl.DYNAMIC_DRAW);
    }
    // Each program hears once a picture what is the same for all of it.
    this.picture += 1;
    let mine = false;
    for (const run of runs) {
      if ("draw" in run) {
        run.draw();
        mine = false;
        continue;
      }
      if (!mine) this.takeUp();
      mine = true;
      gl.bindTexture(gl.TEXTURE_2D, run.texture);
      gl.drawElements(gl.TRIANGLES, ((run.to - run.from) / 4) * 6, gl.UNSIGNED_SHORT, (run.from / 4) * 12);
    }
    Layout.none(gl);
    for (const i of [1, 2, 3]) gl.disableVertexAttribArray(i);
    this.runs = [];
  }

  private takeUp() {
    const { gl } = this;
    const { program, un } = this.recipe.ready;
    gl.useProgram(program);
    if (this.heard !== this.picture) {
      this.heard = this.picture;
      gl.uniform2f(un.size!, this.w, this.h);
      gl.uniform1i(un.image!, 0);
    }
    gl.activeTexture(gl.TEXTURE0);
    Layout.none(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.order);
    for (const i of [0, 1, 2]) gl.enableVertexAttribArray(i);
    gl.disableVertexAttribArray(3);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, BYTES, 0);
    gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, BYTES, 8);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, BYTES, 12);
  }

  destroy() {
    this.gl.deleteBuffer(this.corners);
    this.gl.deleteBuffer(this.order);
  }
}

/** The spot's picture is this much wider than the spot. */
const SPOT_REACH = 1.18;
const SPOT = 12;
function paintSpot(): Picture {
  return numbers(SPOT, SPOT, (x, y) => {
    const d = Math.hypot(x + 0.5 - SPOT / 2, y + 0.5 - SPOT / 2) / (SPOT / 2);
    return clamp((1 / SPOT_REACH - d) * 5 + 0.5);
  });
}

/** Across: a line from one edge to the other. Down: from a hair to the widest. */
function paintEdge(): Picture {
  return numbers(EDGE, EDGE, (x, y) => {
    const w = (y / (EDGE - 1)) * WIDEST;
    const u = x / (EDGE - 1);
    // A hair is as much fainter as it is thinner than a point.
    return clamp((w + 1) * Math.min(u, 1 - u)) * clamp(w * 1.4 + 0.15);
  });
}

/** A white picture whose every point is as clear as `f` says. */
function numbers(w: number, h: number, f: (x: number, y: number) => number): Picture {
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
