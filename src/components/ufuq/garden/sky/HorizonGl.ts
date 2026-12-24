/**
 * The open sky over the garden, on the graphics chip: small WebGL, no library. It is
 * told the time and the light of the hour (skyLook.ts), and draws one picture.
 *
 * It is made ready in short steps, and tries itself out on a small picture first: a
 * chip that draws the clouds wrong, or too slowly, keeps the sky the garden draws for
 * itself (gardenSky.ts).
 */
import { AIR_PICTURE, bandPicture, readPicture, type SkyPicture } from "@/components/background/sky/skyPictures";
import { loneTexels } from "@/components/background/sky/skyMath";
import { JOIN_FRAGMENT, SHEET_VERTEX } from "@/components/background/sky/skyShaders";
import { groundOf } from "@/components/ufuq/garden/gardenMath";
import { clamp } from "@/components/ufuq/garden/gardenNoise";
import type { SkyLook } from "@/components/ufuq/garden/sky/skyLook";
import { AIR_FRAGMENT, PLATE_FRAGMENT, PLATE_VERTEX, SKY_FRAGMENT, STARS_FRAGMENT, STARS_VERTEX, VEIL_FRAGMENT } from "@/components/ufuq/garden/sky/skyShaders";
import { ringOf, STRIDE, TURN } from "@/components/ufuq/garden/sky/skyStars";

/** One small picture of clouds takes a good chip a few milliseconds. Past the first of these a lighter sky; past the second none of this. */
const WEAK = 18;
const TOO_WEAK = 90;
/** That picture's size, and an hour with many clouds in it. */
const TRIAL = [192, 384, 2500] as const;
/** More wrong points than this in it, and the chip cannot draw clouds. A right one has none. */
const TORN = 8;
/** The air and the veil are soft, so they are drawn smaller: this many of the page's pixels to one of their own. */
const SMALL = 1.25;
/** The same on a slow chip. */
const SMALLER = 2.5;
/** Seconds from one picture of the air to the next. */
const AIR_EVERY = 1 / 6;
/** The sky goes on a little below the feet of the hills. */
const BELOW = 40;

type Program = { program: WebGLProgram; un: Record<string, WebGLUniformLocation> };
/** A picture the chip draws for itself. */
type Sheet = { picture: WebGLTexture; frame: WebGLFramebuffer; w: number; h: number };
type Air = Sheet & { at: number };
const NAMES = ["join", "air", "veil", "sky", "stars", "plate"] as const;

/** This chip draws the sky wrong, and always will. */
export class UnfitChip extends Error {}
/** The sky's pictures did not come: that says nothing about the chip. */
export class NoPictures extends Error {}

export type SkyMoment = {
  look: SkyLook;
  /** Seconds since the garden opened, for the stars; and into the sky's own weather, for the clouds. */
  t: number;
  hour: number;
  /** How cloudy it is, 0 to 1. */
  weather: number;
  /** How far above their own place this page has the Moon and the sun. */
  gone: number;
  /** How much of the Moon shows, with its light on the clouds round it: 0 to 1. */
  moon: number;
};

/** The Moon's radius. */
export const moonSize = (w: number) => clamp(w * 0.082, 26, 46);

export class HorizonGl {
  private readonly programs = {} as Record<(typeof NAMES)[number], Program>;
  private readonly corners: WebGLBuffer;
  private readonly stars: WebGLBuffer;
  private count = 0;
  private readonly noise: Sheet;
  private readonly band: Sheet;
  private readonly bandOf: SkyPicture;
  private unrolled = false;
  /** The last two pictures of the air, the older first. */
  private air: [Air, Air];
  private readonly veil: Sheet;
  private moon: WebGLTexture | null = null;
  private readonly toDo: Array<{ run: () => void; needs?: SkyPicture }> = [];
  private readonly read = new Map<SkyPicture, TexImageSource>();
  private missing: unknown = null;
  /** The chip was timed at its first clouds, and it is a slow one. */
  weak = false;
  /** The picture goes on below the sky, for the garden that is laid over it (chip/ChipGarden.ts). */
  tall = false;
  private below = 0;
  private w = 1;
  private ground = 1;
  private high = 1;
  private dpr = 1;

  /** Null where the phone has no WebGL. */
  static on(canvas: HTMLCanvasElement, w: number): HorizonGl | null {
    try {
      const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
      if (!gl || gl.isContextLost()) return null;
      // A chip that counts only in short numbers cannot place the clouds.
      if (!gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision) return null;
      return new HorizonGl(canvas, gl, w);
    } catch {
      return null;
    }
  }

  private constructor(private readonly canvas: HTMLCanvasElement, private readonly gl: WebGLRenderingContext, w: number) {
    this.bandOf = bandPicture(w);
    for (const picture of [AIR_PICTURE, this.bandOf]) {
      readPicture(picture).then((image) => this.read.set(picture, image), (why: unknown) => { this.missing = why ?? "none"; });
    }
    this.corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.stars = gl.createBuffer()!;
    this.noise = this.sheet(AIR_PICTURE.w, AIR_PICTURE.h, true);
    this.band = this.sheet(1, 1, true);
    this.air = [0, 1].map(() => ({ ...this.sheet(1, 1), at: NaN })) as [Air, Air];
    this.veil = this.sheet(1, 1);
    // All handed to the chip at once, and asked about one at a time later: the asking is what holds the page up.
    const source: Record<(typeof NAMES)[number], [string, string]> = {
      join: [SHEET_VERTEX, JOIN_FRAGMENT], air: [SHEET_VERTEX, AIR_FRAGMENT], veil: [SHEET_VERTEX, VEIL_FRAGMENT],
      sky: [SHEET_VERTEX, SKY_FRAGMENT], stars: [STARS_VERTEX, STARS_FRAGMENT], plate: [PLATE_VERTEX, PLATE_FRAGMENT],
    };
    for (const name of NAMES) {
      const program = this.build(...source[name]);
      this.toDo.push({ run: () => { this.programs[name] = this.settle(program); } });
    }
    this.toDo.push({ needs: AIR_PICTURE, run: () => this.join(AIR_PICTURE, this.noise) });
    this.toDo.push({ run: () => this.tryOut() });
    this.toDo.push({ needs: this.bandOf, run: () => {
      const less = this.weak ? 2 : 1;
      this.cut(this.band, this.bandOf.w / less, this.bandOf.h / less);
      this.join(this.bandOf, this.band);
      this.unrolled = true;
    } });
  }

  /* ── Getting ready ──────────────────────────────────────────────── */

  /** The next step needs a picture that is still on its way. */
  get waiting(): boolean {
    const needs = this.toDo[0]?.needs;
    return Boolean(needs && !this.missing && !this.read.has(needs));
  }

  /** One step of getting ready, each short. True once there is nothing left to do. Throws where this chip is not fit for it. */
  prepare(): boolean {
    if (this.waiting) return false;
    this.toDo.shift()?.run();
    return !this.toDo.length;
  }

  /** Whether this chip can draw clouds at all, and how fast: the same small picture of them on every phone. */
  private tryOut() {
    const { gl } = this;
    const [air] = this.air;
    const [w, h, hour] = TRIAL;
    this.cut(air, w, h);
    const un = this.use("air", { orb: [w * 0.4, 110], res: [w * 2, h * 2], ground: [h * 2], t: [hour], cover: [0], ice: [1], edge: [0.2] });
    this.look(un.noise, 0, this.noise.picture);
    const px = new Uint8Array(w * h * 4);
    const draw = (wide: number, high: number) => {
      const from = performance.now();
      this.fill(air);
      // Asked for some of it back, the chip must finish.
      gl.bindFramebuffer(gl.FRAMEBUFFER, air.frame);
      gl.readPixels(0, 0, wide, high, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return performance.now() - from;
    };
    // The first drawing also wakes the program up, so only the others are a fair measure of the chip; and the best of
    // them, for the garden may be painting at the same time.
    draw(w, h);
    if (loneTexels(px, w, h) > TORN) throw new UnfitChip("This chip draws the clouds wrong.");
    let took = draw(1, 1);
    for (let i = 0; i < 3 && took > WEAK; i++) took = Math.min(took, draw(1, 1));
    if (took > TOO_WEAK) throw new Error("This chip is too slow for the open sky.");
    this.weak = took > WEAK;
  }

  /** Puts one of the sky's pictures together, where the shaders read it. */
  private join(picture: SkyPicture, sheet: Sheet) {
    const { gl } = this;
    const image = this.read.get(picture);
    if (!image) throw new NoPictures(`The sky's picture did not come: ${this.missing}`);
    const from = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from);
    // Numbers, not colours: taken as they are.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    this.smooth();
    const un = this.use("join", { size: [picture.w, picture.h * 2] });
    this.look(un.im, 0, from);
    this.fill(sheet);
    gl.bindTexture(gl.TEXTURE_2D, sheet.picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.deleteTexture(from);
    this.read.delete(picture);
    if ("close" in image) image.close();
  }

  private build(vertex: string, fragment: string): WebGLProgram {
    const { gl } = this;
    const program = gl.createProgram()!;
    // Always the first two places, so moving from one program to the next is simple.
    gl.bindAttribLocation(program, 0, "a");
    gl.bindAttribLocation(program, 1, "b");
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    return program;
  }

  private settle(program: WebGLProgram): Program {
    const { gl } = this;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const why = gl.getAttachedShaders(program)?.map((s) => gl.getShaderInfoLog(s)).join(" ");
      throw new UnfitChip(gl.getProgramInfoLog(program) || why || "sky shader");
    }
    const un: Program["un"] = {};
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const { name } = gl.getActiveUniform(program, i)!;
      un[name] = gl.getUniformLocation(program, name)!;
    }
    return { program, un };
  }

  private sheet(w: number, h: number, repeat = false): Sheet {
    const { gl } = this;
    const picture = gl.createTexture()!;
    const frame = gl.createFramebuffer()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.smooth(repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { picture, frame, w, h };
  }

  /** The same sheet in another size, empty. */
  private cut(sheet: Sheet, w: number, h: number) {
    const { gl } = this;
    [sheet.w, sheet.h] = [w, h];
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sheet.picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }

  private smooth(wrap: number = this.gl.CLAMP_TO_EDGE) {
    const { gl } = this;
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, wrap);
  }

  /* ── What is drawn, and where ───────────────────────────────────── */

  resize(w: number, h: number, dpr: number, stars: Float32Array) {
    const { gl, canvas } = this;
    this.w = w;
    this.ground = groundOf(h);
    this.high = Math.min(h, this.ground + BELOW);
    this.dpr = dpr;
    const high = this.tall ? h : this.high;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(high * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${high}px`;
    this.below = canvas.height - Math.round(this.high * dpr);
    const small = this.weak ? SMALLER : SMALL;
    for (const air of this.air) {
      this.cut(air, Math.ceil(w / small), Math.ceil(this.ground / small));
      air.at = NaN;
    }
    this.cut(this.veil, Math.ceil(w / small), Math.ceil(this.high / small));
    this.count = stars.length / STRIDE;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stars);
    gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW);
  }

  setMoon(image: HTMLCanvasElement) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    this.moon ??= gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.moon);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    this.smooth();
  }

  /** Turns to a program, and gives it these numbers and the look's own by their names. */
  private use(name: (typeof NAMES)[number], own: SkyLook, look?: SkyLook) {
    const { gl } = this;
    const { program, un } = this.programs[name];
    gl.useProgram(program);
    for (const key of Object.keys(un)) {
      const v = own[key] ?? look?.[key];
      if (!v) continue;
      const at = un[key]!;
      if (v.length === 1) gl.uniform1f(at, v[0]!);
      else if (v.length === 2) gl.uniform2f(at, v[0]!, v[1]!);
      else if (v.length === 3) gl.uniform3f(at, v[0]!, v[1]!, v[2]!);
      else gl.uniform4f(at, v[0]!, v[1]!, v[2]!, v[3]!);
    }
    return un;
  }

  private look(at: WebGLUniformLocation | undefined, unit: number, picture: WebGLTexture) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, picture);
    if (at) gl.uniform1i(at, unit);
    gl.activeTexture(gl.TEXTURE0);
  }

  private whole() {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.enableVertexAttribArray(0);
    gl.disableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** The program in use, on this sheet, as it is: no mixing. */
  private fill(sheet: Sheet) {
    const { gl } = this;
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.frame);
    gl.viewport(0, 0, sheet.w, sheet.h);
    this.whole();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /* ── One picture ────────────────────────────────────────────────── */

  draw(m: SkyMoment) {
    if (this.toDo.length) return;
    const { gl, w, ground, high, dpr } = this;
    const { look, t } = m;
    const one = (name: string) => look[name]![0]!;
    const place = (name: string) => {
      const [x, y, leaves] = look[name] as [number, number, number];
      return [x * w, y * ground - m.gone * leaves] as const;
    };
    const sunPx = place("sunAt");
    const moonPx = place("moonAt");
    const own: SkyLook = {
      res: [w, high], ground: [ground], high: [high], ring: ringOf(w, ground), sunPx, moonPx, turn: [t * TURN], t: [t], dpr: [dpr], moonR: [moonSize(w)],
      glowR: [clamp(w * one("reach"), 260, 620)], unrolled: [this.unrolled ? 1 : 0], moonlit: [one("moonlit") * m.moon],
      middle: [1 - this.bandOf.middle],
    };
    // Clouds are lit from between the two while one gives way to the other.
    const sun = one("sun");
    const from = [moonPx[0] + (sunPx[0] - moonPx[0]) * sun, Math.min(moonPx[1] + (sunPx[1] - moonPx[1]) * sun, ground * 0.97)];
    const between = this.airAt(m, from);

    let un = this.use("veil", { ...own, between: [between] }, look);
    this.look(un.air, 0, this.air[0].picture);
    this.look(un.air2, 1, this.air[1].picture);
    this.fill(this.veil);

    if (this.below) {
      // What is under the sky has the colour of the horizon until the garden is there.
      const [r, g, b] = look.c5 as [number, number, number];
      gl.clearColor(r, g, b, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.viewport(0, this.below, this.canvas.width, this.canvas.height - this.below);
    un = this.use("sky", own, look);
    this.look(un.band, 0, this.band.picture);
    this.whole();
    gl.enable(gl.BLEND);
    if (one("stars") > 0.02) {
      gl.blendFunc(gl.ONE, gl.ONE);
      this.use("stars", own, look);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.stars);
      gl.enableVertexAttribArray(0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, STRIDE * 4, 0);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE * 4, 16);
      gl.drawArrays(gl.POINTS, 0, this.count);
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const moon = one("moon") * m.moon;
    if (this.moon && moon > 0.01) this.plate(this.moon, moon, moonPx[0], moonPx[1], moonSize(w));
    this.plate(this.veil.picture, 1, w / 2, high / 2, w / 2, high / 2);
  }

  private plate(picture: WebGLTexture, al: number, x: number, y: number, half: number, tall?: number) {
    const { w, high } = this;
    // Pictures the page painted stand on their heads here; those the chip painted do not.
    const un = this.use("plate", { al: [al], box: [(x / w) * 2 - 1, 1 - (y / high) * 2, half / w * 2, ((tall ?? -half) / high) * 2] });
    this.look(un.im, 0, picture);
    this.whole();
  }

  /** Two pictures of the air, one just gone and one just ahead; and how far the sky is from the first to the second. */
  private airAt(m: SkyMoment, orb: number[]): number {
    const [gone, next] = this.air;
    if (!(m.t <= next.at) || !(gone.at <= m.t)) {
      // The next has come: it is the last one now, and the one before it is painted over.
      this.air = [next, gone];
      if (!(Math.abs(m.t - next.at) < AIR_EVERY)) this.drawAir(m, next, m.t, orb);
      // A slow phone's next picture may be further on than one step.
      this.drawAir(m, gone, Math.max(next.at, m.t - AIR_EVERY / 2) + AIR_EVERY, orb);
    }
    const [a, b] = this.air;
    return clamp((m.t - a.at) / (b.at - a.at));
  }

  private drawAir(m: SkyMoment, air: Air, at: number, orb: number[]) {
    const { w, ground } = this;
    const un = this.use("air", { res: [w, this.high], ground: [ground], orb, t: [at + m.hour], cover: [m.look.cover![0]! + (m.weather - 0.5) * 0.24] }, m.look);
    this.look(un.noise, 0, this.noise.picture);
    this.fill(air);
    air.at = at;
  }

  /** The air is worked out again: something other than time has changed it. */
  freshen() {
    for (const air of this.air) air.at = NaN;
  }

  /** The chip itself, for what is laid over the sky. It must leave the page's own frame in use. */
  get chip(): WebGLRenderingContext {
    return this.gl;
  }

  /** Gives the graphics chip its memory back at once. */
  destroy() {
    for (const image of this.read.values()) if ("close" in image) image.close();
    this.read.clear();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
