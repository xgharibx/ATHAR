/**
 * The moving sky, in one small WebGL canvas with no library. The graphics chip
 * makes the clouds and the mist, turns the Milky Way and moves the stars; the page
 * only tells it the time and where the words are.
 *
 * The words are drawn once into a small picture of their own, the hush. Every
 * star looks itself up in it: behind a word it goes out, whole, never cut in half.
 */
import type { Rgb } from "@/components/ufuq/garden/gardenNoise";
import { CALM_EDGE, lift, loneTexels, QUIET_PAD, SPEEDS, STRIDE, type QuietBox } from "./skyMath";
import { AIR_PICTURE, bandPicture, readPicture, type SkyPicture } from "./skyPictures";
import { arriving, METEOR_REACH, METEOR_SECONDS, type SkyScene } from "./skyScene";
import {
  AIR_FRAGMENT, BACK_FRAGMENT, FRONT_FRAGMENT, GLOW, HUSH_FRAGMENT, HUSH_VERTEX, JOIN_FRAGMENT, PICTURE, PLATE_FRAGMENT, PLATE_VERTEX,
  SHEET_VERTEX, STARS_FRAGMENT, STARS_VERTEX, STREAK,
} from "./skyShaders";

/** One small picture of clouds takes a good chip a few milliseconds. Past the first of these a lighter sky; past the second none of this. */
const WEAK = 18;
const TOO_WEAK = 90;
/** That picture: its size, and an hour with many clouds in it. */
const TRIAL = [192, 416, 2500] as const;
/** More wrong points than this in it, and the chip cannot draw clouds. A right one has none. */
const TORN = 8;
/** So many of the page's pixels to one of the small picture's own. */
const HUSH_SCALE = 3;
const AIR_SCALE = 2;
/** Each picture keeps its own place, and 0 is for whatever is looked at once. */
const [HAND, HUSH, NOISE, BAND, AIR] = [0, 1, 2, 3, 4];

const WHITE: Rgb = [255, 255, 255];
type Program = { program: WebGLProgram; un: Record<string, WebGLUniformLocation> };
/** Points kept on the graphics chip until they change. */
type Points = { sent: Float32Array | null; buffer: WebGLBuffer };
/** A picture the chip draws for itself. */
type Sheet = { picture: WebGLTexture; frame: WebGLFramebuffer; w: number; h: number };
const NAMES = ["join", "hush", "air", "back", "stars", "plate", "front"] as const;

export class SkyGl {
  private readonly programs = {} as Record<(typeof NAMES)[number], Program>;
  private readonly milkyWay: SkyPicture;
  private readonly corners: WebGLBuffer;
  private readonly map: Points;
  private readonly near: Points;
  private readonly noise: Sheet;
  private readonly band: Sheet;
  private readonly air: Sheet;
  private readonly hush: Sheet & { boxes: readonly QuietBox[] | null; buffer: WebGLBuffer };
  private readonly pictures = new Map<HTMLCanvasElement, WebGLTexture>();
  private readonly toDo: Array<{ run: () => void; needs?: SkyPicture }> = [];
  private readonly blank: WebGLTexture;
  private unrolled = false;
  /** The pictures it is made of, as they arrive. */
  private readonly read = new Map<SkyPicture, TexImageSource>();
  private missing: unknown = null;
  /** The chip was timed at its first clouds, and it is a slow one. */
  weak = false;
  private dpr = 1;

  /** Null where the phone has no WebGL: the still sky stays. */
  static on(canvas: HTMLCanvasElement, shape: SkyScene["shape"], milky: boolean): SkyGl | null {
    try {
      const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
      if (!gl || gl.isContextLost()) return null;
      // A chip that counts only in short numbers cannot place the clouds; it keeps the still sky.
      if (!gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision) return null;
      return new SkyGl(canvas, gl, shape, milky);
    } catch {
      return null;
    }
  }

  private constructor(private readonly canvas: HTMLCanvasElement, private readonly gl: WebGLRenderingContext, shape: SkyScene["shape"], milky: boolean) {
    this.milkyWay = bandPicture(shape.w);
    for (const picture of milky ? [AIR_PICTURE, this.milkyWay] : [AIR_PICTURE]) {
      readPicture(picture).then((image) => this.read.set(picture, image), (why: unknown) => { this.missing = why ?? "none"; });
    }
    const points = (): Points => ({ sent: null, buffer: gl.createBuffer()! });
    this.map = points();
    this.near = points();
    this.corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.noise = this.sheet(NOISE, AIR_PICTURE.w, AIR_PICTURE.h, gl.REPEAT, gl.REPEAT);
    this.band = this.sheet(BAND, 1, 1);
    this.air = this.sheet(AIR, 1, 1);
    this.hush = { ...this.sheet(HUSH, 1, 1), boxes: null, buffer: gl.createBuffer()! };
    // Something to look at for the shapes that need no picture; without it Android fills its log with warnings.
    gl.activeTexture(gl.TEXTURE0);
    this.blank = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // All handed to the chip at once, and asked about one at a time later: the asking is what holds the page up.
    const source: Record<(typeof NAMES)[number], [string, string]> = {
      join: [SHEET_VERTEX, JOIN_FRAGMENT], hush: [HUSH_VERTEX, HUSH_FRAGMENT], air: [SHEET_VERTEX, AIR_FRAGMENT],
      back: [SHEET_VERTEX, BACK_FRAGMENT], stars: [STARS_VERTEX, STARS_FRAGMENT], plate: [PLATE_VERTEX, PLATE_FRAGMENT], front: [SHEET_VERTEX, FRONT_FRAGMENT],
    };
    for (const name of NAMES) {
      const program = this.build(...source[name]);
      this.toDo.push({ run: () => { this.programs[name] = this.settle(program); } });
    }
    this.toDo.push({ needs: AIR_PICTURE, run: () => {
      this.join(AIR_PICTURE, this.noise);
      gl.activeTexture(gl.TEXTURE0 + NOISE);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.activeTexture(gl.TEXTURE0);
    } });
    this.toDo.push({ run: () => this.tryOut() });
    if (milky) this.toDo.push({ needs: this.milkyWay, run: () => this.unroll() });
  }

  /** Whether this chip can draw clouds at all, and how fast: the same small picture of them on every phone. */
  private tryOut() {
    const { gl, air } = this;
    const [w, h, hour] = TRIAL;
    [air.w, air.h] = [w, h];
    gl.activeTexture(gl.TEXTURE0 + AIR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.activeTexture(gl.TEXTURE0);
    const un = this.use(this.programs.air);
    gl.uniform2f(un.res!, w * AIR_SCALE, h * AIR_SCALE);
    gl.uniform3f(un.orb!, w * 0.4, 170, 32);
    gl.uniform1f(un.t!, hour);
    gl.uniform1f(un.cover!, -0.02);
    const px = new Uint8Array(w * h * 4);
    const draw = (wide: number, high: number) => {
      const from = performance.now();
      this.fill(air, this.programs.air);
      // Asked for some of it back, the chip must finish.
      gl.bindFramebuffer(gl.FRAMEBUFFER, air.frame);
      gl.readPixels(0, 0, wide, high, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return performance.now() - from;
    };
    // The first drawing also wakes the program up; only the second is a fair measure of the chip.
    draw(w, h);
    if (loneTexels(px, w, h) > TORN) throw new Error("This chip draws the clouds wrong.");
    const took = draw(1, 1);
    if (took > TOO_WEAK) throw new Error("This chip is too slow for the moving sky.");
    this.weak = took > WEAK;
  }

  /** The next step needs a picture that is still on its way. */
  get waiting(): boolean {
    const needs = this.toDo[0]?.needs;
    return Boolean(needs && !this.missing && !this.read.has(needs));
  }

  /** One step of getting ready, each short. True once there is nothing left to do. */
  prepare(): boolean {
    if (this.waiting) return false;
    this.toDo.shift()?.run();
    return !this.toDo.length;
  }

  /** Puts one of the sky's pictures where the chip looks for it. */
  private join(picture: SkyPicture, sheet: Sheet) {
    const { gl } = this;
    const image = this.read.get(picture);
    if (!image) throw new Error(`The sky's picture did not come: ${this.missing}`);
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + HAND);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    // Numbers, not colours: taken as they are.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    this.smoothPicture();
    gl.uniform2f(this.use(this.programs.join).size!, picture.w, picture.h * 2);
    this.fill(sheet, this.programs.join);
    gl.deleteTexture(texture);
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    this.read.delete(picture);
    if ("close" in image) image.close();
  }

  private build(vertex: string, fragment: string): WebGLProgram {
    const { gl } = this;
    const program = gl.createProgram()!;
    // Always the first two places, so moving from one shader to the next is simple.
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
      throw new Error(gl.getProgramInfoLog(program) || why || "sky shader");
    }
    const un: Program["un"] = {};
    gl.useProgram(program);
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const { name } = gl.getActiveUniform(program, i)!;
      un[name] = gl.getUniformLocation(program, name)!;
    }
    for (const [name, place] of [["hush", HUSH], ["noise", NOISE], ["band", BAND], ["air", AIR]] as const) if (un[name]) gl.uniform1i(un[name], place);
    return { program, un };
  }

  private sheet(place: number, w: number, h: number, acrossWrap: number = this.gl.CLAMP_TO_EDGE, upWrap: number = this.gl.CLAMP_TO_EDGE): Sheet {
    const { gl } = this;
    const picture = gl.createTexture()!;
    const frame = gl.createFramebuffer()!;
    gl.activeTexture(gl.TEXTURE0 + place);
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.smoothPicture(acrossWrap, upWrap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    return { picture, frame, w, h };
  }

  private smoothPicture(across: number = this.gl.CLAMP_TO_EDGE, up: number = this.gl.CLAMP_TO_EDGE) {
    const { gl } = this;
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, across);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, up);
  }

  resize(w: number, h: number, dpr: number, slow = false) {
    const { gl } = this;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.hush.boxes = null;
    for (const [sheet, place, scale] of [[this.hush, HUSH, HUSH_SCALE], [this.air, AIR, slow ? AIR_SCALE * 1.6 : AIR_SCALE]] as const) {
      sheet.w = Math.ceil(w / scale);
      sheet.h = Math.ceil(h / scale);
      gl.activeTexture(gl.TEXTURE0 + place);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sheet.w, sheet.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  private pictureOf(canvas: HTMLCanvasElement): WebGLTexture {
    const { gl } = this;
    let texture = this.pictures.get(canvas);
    if (texture) return texture;
    texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    this.smoothPicture();
    this.pictures.set(canvas, texture);
    return texture;
  }

  /** Lets go of the pictures of a sky that is gone. */
  forget() {
    for (const texture of this.pictures.values()) this.gl.deleteTexture(texture);
    this.pictures.clear();
  }

  draw(s: SkyScene) {
    const { gl } = this;
    const { palette } = s;
    if (this.toDo.length) return;
    this.drawHush(s);
    const windy = palette.clouds > 0;
    const milky = this.unrolled && palette.kind !== "day" && s.map.length > 0 && s.orb !== null;
    if (windy) this.drawAir(s);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (milky && palette.milky) this.drawBack(s);
    if (s.map.length) this.drawStars(s, this.map, s.map, milky);
    this.drawOrb(s);
    if (windy) this.drawFront(s);
    // Your own stars are the nearest of all: no cloud covers them.
    if (s.map.length) this.drawStars(s, this.near, s.near, false);
  }

  /* ── The shared small steps ─────────────────────────────────────── */

  private use(p: Program) {
    this.gl.useProgram(p.program);
    return p.un;
  }
  private color(at: WebGLUniformLocation | undefined, c: Rgb) {
    if (at) this.gl.uniform3f(at, c[0] / 255, c[1] / 255, c[2] / 255);
  }
  private orbTo(un: Program["un"], s: SkyScene) {
    const { orb } = s;
    this.gl.uniform3f(un.orb!, orb?.x ?? s.shape.w * 0.2, orb?.y ?? 180, orb?.r ?? 0);
    if (un.shown) this.gl.uniform1f(un.shown, orb ? orb.show * orb.lit : 0);
  }

  private wholeSheet() {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    this.only(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Numbers, not light: written as they are, with no mixing. */
  private fill(sheet: Sheet, p: Program) {
    const { gl } = this;
    this.use(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.frame);
    gl.viewport(0, 0, sheet.w, sheet.h);
    gl.disable(gl.BLEND);
    this.wholeSheet();
    gl.enable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Two groups of four numbers for each point. */
  private eights() {
    const { gl } = this;
    this.only(0, 1);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, STRIDE * 4, 0);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE * 4, 16);
  }

  /** Turns on these places of the next shader's input and no others. */
  private only(...places: number[]) {
    for (let i = 0; i < 2; i++) if (places.includes(i)) this.gl.enableVertexAttribArray(i);
    else this.gl.disableVertexAttribArray(i);
  }

  /* ── The layers ─────────────────────────────────────────────────── */

  /** The Milky Way, once. It joins up with itself, so it can turn for ever. */
  private unroll() {
    const { gl, band, milkyWay } = this;
    [band.w, band.h] = this.weak ? [milkyWay.w / 2, milkyWay.h / 2] : [milkyWay.w, milkyWay.h];
    gl.activeTexture(gl.TEXTURE0 + BAND);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, band.w, band.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.smoothPicture(gl.REPEAT);
    this.join(milkyWay, band);
    this.unrolled = true;
  }

  private drawAir(s: SkyScene) {
    const { gl } = this;
    const un = this.use(this.programs.air);
    gl.uniform2f(un.res!, s.shape.w, s.shape.h);
    gl.uniform1f(un.t!, s.t + s.hour);
    gl.uniform1f(un.cover!, s.palette.kind === "day" ? 0.03 : -0.02);
    this.orbTo(un, s);
    this.fill(this.air, this.programs.air);
  }

  private turnTo(un: Program["un"], s: SkyScene) {
    const { gl } = this;
    const { shape } = s;
    gl.uniform2f(un.res!, shape.w, shape.h);
    gl.uniform2f(un.pole!, shape.pole[0], shape.pole[1]);
    // The picture is one for all phones, so its middle is laid on this screen's own.
    const deep = shape.far - shape.near;
    const near = shape.arch - this.milkyWay.middle * deep;
    gl.uniform2f(un.reach!, near, near + deep);
    gl.uniform4f(un.turn!, shape.from, shape.span, (s.t * SPEEDS[0]) % shape.span, (s.hour * 0.0137) % 1);
  }

  private drawBack(s: SkyScene) {
    const { gl } = this;
    const { palette } = s;
    const un = this.use(this.programs.back);
    this.turnTo(un, s);
    this.orbTo(un, s);
    gl.uniform1f(un.up!, lift(s.scroll, 0));
    gl.uniform1f(un.much!, palette.milky);
    this.color(un.core, palette.core);
    this.color(un.arms, palette.arms);
    this.color(un.nursery, palette.nursery);
    this.wholeSheet();
  }

  private drawFront(s: SkyScene) {
    const { gl } = this;
    const { palette } = s;
    const un = this.use(this.programs.front);
    gl.uniform2f(un.res!, s.shape.w, s.shape.h);
    gl.uniform1f(un.much!, palette.clouds);
    gl.uniform1f(un.halo!, palette.glow);
    gl.uniform1f(un.day!, palette.kind === "day" ? 1 : 0);
    this.orbTo(un, s);
    this.color(un.shade, palette.shade);
    this.color(un.lining, palette.lining);
    this.color(un.mist, palette.mist);
    this.wholeSheet();
  }

  /** Where the words are, drawn again only when they move. */
  private drawHush(s: SkyScene) {
    const { gl, hush } = this;
    if (hush.boxes === s.boxes) return;
    hush.boxes = s.boxes;
    const out: number[] = [];
    for (const b of s.boxes) {
      const hw = b.hw + QUIET_PAD;
      const hh = b.hh + QUIET_PAD;
      const x1 = hw + CALM_EDGE;
      const y1 = hh + CALM_EDGE;
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]] as const) out.push(b.x + x * x1, b.y + y * y1, x * x1, y * y1, hw, hh, b.round, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, hush.frame);
    gl.viewport(0, 0, hush.w, hush.h);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (out.length) {
      const un = this.use(this.programs.hush);
      gl.bindBuffer(gl.ARRAY_BUFFER, hush.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.DYNAMIC_DRAW);
      this.eights();
      gl.uniform2f(un.res!, s.shape.w, s.shape.h);
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_COLOR);
      gl.drawArrays(gl.TRIANGLES, 0, out.length / STRIDE);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private drawStars(s: SkyScene, kept: Points, stars: Float32Array, rich: boolean) {
    if (!stars.length) return;
    const { gl } = this;
    const un = this.use(this.programs.stars);
    this.turnTo(un, s);
    // The shader turns each star itself, from the whole time.
    this.orbTo(un, s);
    gl.uniform3f(un.speed!, SPEEDS[0], SPEEDS[1], SPEEDS[2]);
    gl.uniform3f(un.lifted!, lift(s.scroll, 0), lift(s.scroll, 1), lift(s.scroll, 2));
    gl.uniform1f(un.t!, s.t);
    gl.uniform1f(un.scroll!, s.scroll);
    gl.uniform1f(un.dpr!, this.dpr);
    gl.uniform1f(un.plain!, s.palette.plain ? 1 : 0);
    gl.uniform1f(un.rich!, rich ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, kept.buffer);
    if (kept.sent !== stars) {
      kept.sent = stars;
      gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW);
    }
    this.eights();
    gl.drawArrays(gl.POINTS, 0, stars.length / STRIDE);
  }

  /** The Moon or the sun, and a shooting star: all of them behind the clouds. */
  private drawOrb(s: SkyScene) {
    const { gl } = this;
    const { orb, palette, t, meteor } = s;
    const un = this.use(this.programs.plate);
    gl.uniform2f(un.res!, s.shape.w, s.shape.h);
    const put = (mode: number, x: number, y: number, w: number, h: number, alpha: number, tint: Rgb = WHITE, rot = 0, picture?: HTMLCanvasElement) => {
      if (alpha <= 0.002) return;
      if (picture) gl.bindTexture(gl.TEXTURE_2D, this.pictureOf(picture));
      gl.uniform1f(un.mode!, mode);
      gl.uniform2f(un.mid!, x, y);
      gl.uniform2f(un.size!, w, h);
      gl.uniform1f(un.rot!, rot);
      gl.uniform1f(un.al!, alpha);
      this.color(un.tint, tint);
      this.wholeSheet();
    };
    gl.activeTexture(gl.TEXTURE0 + HAND);
    if (orb?.sun) {
      put(GLOW, orb.x, orb.y, 560, 560, 0.75 * orb.show, [255, 240, 200]);
      for (let i = 0; i < 2; i++) put(GLOW, orb.x, orb.y, 150, 150, orb.show, [255, 252, 238]);
    } else if (orb && s.moon) {
      const show = orb.show * arriving(s.moon, t);
      if (!palette.clouds) put(GLOW, orb.x, orb.y, 260, 260, 0.2 * show * orb.lit, palette.moon);
      const side = (s.moon.canvas.width / (s.moon.canvas.width - 4)) * orb.r * 2;
      put(PICTURE, orb.x, orb.y, side, side, show, WHITE, 0, s.moon.canvas);
    }
    if (!meteor) return;
    const u = (t - meteor.at) / METEOR_SECONDS;
    if (u <= 0 || u >= 1) return;
    const gone = 1 - (1 - u) ** 2;
    const length = 120 * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.06));
    const { angle } = meteor;
    const x = meteor.x + Math.cos(angle) * METEOR_REACH * gone;
    const y = meteor.y + Math.sin(angle) * METEOR_REACH * gone;
    const light = Math.sin(Math.PI * u);
    put(STREAK, x - (Math.cos(angle) * length) / 2, y - (Math.sin(angle) * length) / 2, length, 3.4, light, [255, 245, 220], angle);
    put(GLOW, x, y, 26, 26, light, [255, 247, 230]);
  }

  /** Gives the graphics chip its memory back at once. */
  destroy() {
    for (const image of this.read.values()) if ("close" in image) image.close();
    this.read.clear();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
