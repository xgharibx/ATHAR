/**
 * The grass on the graphics chip. Every blade is sent there once, as it stands with no wind,
 * and never again: thirty times a second the chip is told only how the air moves along each
 * row (air.ts), and bends the blades itself. Drawn by the browser, the outline of each of the
 * 2,500 blades had to be worked out again for every picture, and that is what made phones
 * stutter.
 *
 * The bend, the taper and the colours are those of the drawn grass (Meadow.drawRow).
 */
import type { Blade } from "@/components/ufuq/garden/meadow";
import { clamp } from "@/components/ufuq/garden/gardenNoise";
import { Air, AIR_SHADER, type AirRow } from "@/components/ufuq/garden/chip/air";
import type { Brush } from "@/components/ufuq/garden/chip/Brush";
import { Layout, Recipe } from "@/components/ufuq/garden/chip/programs";

/** At most so many flowers bow the grass aside at once, as their seeds land. */
const SEEDS = 3;

/**
 * `a`: where it is rooted, its height, half its width. `b`: how it leans, its own moment, how
 * limber it is, and which way it arches. `c`: how far up the blade, which side, its shade.
 */
const VERTEX = `precision highp float;
attribute vec4 a, b;
attribute vec3 c;
uniform vec2 size;
uniform vec4 row;
uniform vec3 now;
uniform vec4 seeds[${SEEDS}];
varying vec4 k;
${AIR_SHADER}
void main() {
  vec2 wind = airAt(a.x);
  float high = a.z;
  for (int i = 0; i < ${SEEDS}; i++) {
    // The grass bows aside where a seed lands.
    vec4 s = seeds[i];
    float d = (a.x - s.x) / 17.0;
    high *= 1.0 - 0.72 * s.z * exp(-d * d) * smoothstep(s.y - 16.0, s.y - 3.0, a.y) * smoothstep(s.y + 40.0, s.y + 22.0, a.y);
  }
  float lean = b.x + wind.x * 0.5 * b.z + sin(now.x + b.y) * 0.05 * (0.25 + wind.y);
  float bend = clamp(lean, -1.35, 1.35) + b.w * 0.85;
  vec2 tip = vec2(sin(bend * 0.72), -cos(bend * 0.82) * (b.w == 0.0 ? 1.0 : 0.82)) * high;
  vec2 mid = vec2(sin(lean * 0.3) * 0.58, -cos(lean * 0.3) * 0.62) * high;
  float t = c.x, s = 1.0 - t;
  vec2 way = normalize(2.0 * s * mid + 2.0 * t * (tip - mid) + vec2(0.0, -0.0001));
  vec2 out1 = vec2(-way.y, way.x);
  // Its width is measured across the page, as it is where a blade is drawn: one that lies down is thin.
  float half1 = a.w * (s * s + 1.8 * s * t) * max(abs(out1.x), 0.3);
  float reach = half1 + (0.5 + now.y) / now.z;
  vec2 p = a.xy + 2.0 * s * t * mid + t * t * tip + out1 * c.y * reach;
  k = vec4(c.y * reach * now.z, half1 * now.z, row.x + clamp((c.z + wind.y * 0.62) * 4.0, 0.0, 4.0) * row.y, (p.y - row.z) * row.w);
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;
const FRAGMENT = `precision highp float;
uniform sampler2D ramp;
uniform vec3 now;
varying vec4 k;
void main() {
  // Softened one point of the screen wide; the nearest grass, out of focus, more. A hair is as much fainter as it is thinner.
  float soft = 1.0 + now.y * 1.6;
  float seen = clamp((k.y - abs(k.x)) / soft + 0.5, 0.0, 1.0) * min(1.0, (k.y * 2.0 + now.y * 0.5) / soft + 0.25);
  gl_FragColor = texture2D(ramp, k.zw) * seen;
}`;
const WORDS = 11;

export type TurfRow = { y: number; h: number; blades: Blade[] } & AirRow;
/** Where a seed lands, and how far the grass has bowed there. */
export type Seed = { x: number; y: number; room: number };
type Row = { layout: Layout; from: number; count: number };

/** The colours of the grass under one light: for each row and each of its shades, from the tip to the root. */
export type Ramp = { width: number; height: number; data: Uint8Array };

export class Turf {
  private readonly recipe: Recipe;
  private readonly vertices: WebGLBuffer;
  private readonly corners: WebGLBuffer;
  private rows: Row[] = [];
  private readonly air: Air;
  private readonly seeds = new Float32Array(SEEDS * 4);
  private ramps = new Map<Ramp, WebGLTexture>();
  private heard = -1;
  private softly = -1;

  /** `shades`: how many of them each row has. */
  constructor(private readonly gl: WebGLRenderingContext, column: number, edge: number, private readonly shades: number) {
    this.recipe = new Recipe(gl, VERTEX, FRAGMENT, ["a", "b", "c"]);
    this.vertices = gl.createBuffer()!;
    this.corners = gl.createBuffer()!;
    this.air = new Air(gl, column, edge);
  }

  prepare() {
    void this.recipe.ready;
  }

  /** The blades of this size of screen. */
  sow(rows: TurfRow[]) {
    const { gl } = this;
    const v: number[] = [];
    const n: number[] = [];
    Layout.none(gl);
    for (const row of this.rows) row.layout.drop();
    this.rows = rows.map(({ y, blades }) => {
      const vertices = v.length / WORDS;
      const from = n.length;
      for (const b of blades) {
        const first = v.length / WORDS - vertices;
        // A short blade far off needs few points; one near the eye bends smoothly.
        const steps = b.h < 12 ? 2 : b.h < 34 ? 3 : 5;
        for (let i = 0; i <= steps; i++) {
          for (const side of [-1, 1]) v.push(b.x, y + b.dy, b.h, b.w / 2, b.lean, b.ph, b.flex, b.arch, i / steps, side, b.shade);
          if (!i) continue;
          const at = first + i * 2;
          n.push(at - 2, at - 1, at, at, at - 1, at + 1);
        }
      }
      return { layout: this.layout(vertices), from, count: n.length - from };
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(n), gl.STATIC_DRAW);
  }

  /** The blades whose first is this one of all. */
  private layout(first: number): Layout {
    const { gl } = this;
    return new Layout(gl, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.corners);
      for (const [i, many, from] of [[0, 4, 0], [1, 4, 16], [2, 3, 32]] as const) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, many, gl.FLOAT, false, WORDS * 4, first * WORDS * 4 + from);
      }
      gl.disableVertexAttribArray(3);
    });
  }

  /** One row, as the air has it. `soft`: how far out of focus. */
  row(r: number, row: TurfRow, ramp: Ramp, page: Brush, time: number, soft: number, seeds: Seed[]) {
    const { gl } = this;
    const at = this.rows[r];
    if (!at?.count) return;
    const { program, un } = this.recipe.ready;
    gl.useProgram(program);
    const first = this.heard !== page.picture;
    if (first || soft !== this.softly) gl.uniform3f(un.now!, (time * 7) % (Math.PI * 2), soft, page.dpr);
    this.softly = soft;
    if (first) {
      this.heard = page.picture;
      gl.uniform2f(un.size!, page.w, page.h);
      gl.uniform1i(un.ramp!, 0);
      this.seeds.fill(0);
      seeds.slice(0, SEEDS).forEach((s, i) => this.seeds.set([s.x, s.y, clamp(s.room), 0], i * 4));
      gl.uniform4fv(un.seeds!, this.seeds);
    }
    const top = row.y - row.h * 1.02;
    gl.uniform4f(un.row!, (r * this.shades + 0.5) / ramp.width, 1 / ramp.width, top, 1 / (row.h * 1.02 + 4));
    this.air.tell(un, row);
    gl.bindTexture(gl.TEXTURE_2D, this.textureOf(ramp));
    at.layout.use();
    gl.drawElements(gl.TRIANGLES, at.count, gl.UNSIGNED_SHORT, at.from * 2);
  }

  private textureOf(ramp: Ramp): WebGLTexture {
    const known = this.ramps.get(ramp);
    if (known) return known;
    const { gl } = this;
    // Two lights at the most: the one that shows, and the one before it.
    for (const [old, texture] of [...this.ramps].slice(0, -1)) {
      gl.deleteTexture(texture);
      this.ramps.delete(old);
    }
    const texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ramp.width, ramp.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, ramp.data);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, gl.CLAMP_TO_EDGE);
    this.ramps.set(ramp, texture);
    return texture;
  }

  destroy() {
    const { gl } = this;
    Layout.none(gl);
    for (const row of this.rows) row.layout.drop();
    gl.deleteBuffer(this.vertices);
    gl.deleteBuffer(this.corners);
    for (const texture of this.ramps.values()) gl.deleteTexture(texture);
    this.ramps.clear();
  }
}

/** Steps from the tip to the root. */
const TALL = 64;

/** The same colours the drawn grass has, as a picture the chip reads. `stops`: those of one shade of one row. */
export function rampOf(rows: number, shades: number, stops: (r: number, shade: number) => ReadonlyArray<readonly [at: number, colour: readonly number[], a: number]>): Ramp {
  const width = rows * shades;
  const data = new Uint8Array(width * TALL * 4);
  for (let r = 0; r < rows; r++) {
    for (let b = 0; b < shades; b++) {
      const list = stops(r, b);
      for (let y = 0; y < TALL; y++) {
        const v = (y + 0.5) / TALL;
        let i = 0;
        while (i < list.length - 2 && v > list[i + 1]![0]) i += 1;
        const [from, c, a] = list[i]!;
        const [to, d, e] = list[i + 1]!;
        const t = clamp((v - from) / Math.max(1e-6, to - from));
        const at = (y * width + r * shades + b) * 4;
        for (let j = 0; j < 3; j++) data[at + j] = Math.round(clamp(c[j]! + (d[j]! - c[j]!) * t, 0, 255));
        data[at + 3] = Math.round(clamp(a + (e - a) * t) * 255);
      }
    }
  }
  return { width, height: TALL, data };
}
