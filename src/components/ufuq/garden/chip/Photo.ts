/**
 * A photograph of the whole picture, for behind the page while the chip is away: phones take
 * it from an app that is out of sight, and the person would come back to an empty sky.
 *
 * The chip makes a small copy for itself, and hands it over a strip at a time with the
 * pictures that follow, when it has long finished it: nothing waits. The browser is never
 * asked for the canvas itself (toBlob, drawImage). Asked once, Android's WebView hands over
 * every later picture in a way that costs it five times as much, until the app is closed.
 */
import { Layout, Recipe } from "@/components/ufuq/garden/chip/programs";

const VERTEX = `
attribute vec2 a;
varying vec2 at;
void main() {
  at = a * 0.5 + 0.5;
  gl_Position = vec4(a, 0.0, 1.0);
}`;
const FRAGMENT = `precision mediump float;
varying vec2 at;
uniform sampler2D image;
void main() { gl_FragColor = vec4(texture2D(image, at).rgb, 1.0); }`;

/** It comes in so many strips, one with each picture. */
const STRIPS = 12;
/** Pictures to let pass before the first: the chip may still be at work on the copy. */
const WAIT = 3;

type Copy = { picture: WebGLTexture; frame: WebGLFramebuffer; w: number; h: number; next: number; seen: boolean; sheet: HTMLCanvasElement; g: CanvasRenderingContext2D };

export class Photo {
  private readonly recipe: Recipe;
  private readonly corners: WebGLBuffer;
  private copy: Copy | null = null;

  constructor(private readonly gl: WebGLRenderingContext) {
    this.recipe = new Recipe(gl, VERTEX, FRAGMENT, ["a"]);
    this.corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  }

  /** To be called right after the picture is drawn, before the browser has it. `w`, `h`: the size to keep it at. */
  take(w: number, h: number) {
    const { gl } = this;
    this.drop();
    const sheet = document.createElement("canvas");
    sheet.width = w;
    sheet.height = h;
    // It is written to and never drawn with, so it has no business on the chip.
    const g = sheet.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!g) return;
    const { program, un } = this.recipe.ready;
    const whole = this.texture();
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, 0);
    const picture = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const frame = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(program);
    gl.uniform1i(un.image!, 0);
    gl.bindTexture(gl.TEXTURE_2D, whole);
    Layout.none(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.enableVertexAttribArray(0);
    for (const i of [1, 2, 3]) gl.disableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteTexture(whole);
    this.copy = { picture, frame, w, h, next: -WAIT, seen: false, sheet, g };
  }

  private texture(): WebGLTexture {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, gl.CLAMP_TO_EDGE);
    return texture;
  }

  /** One more strip, after another picture. All of it once it is there, and null until then. */
  develop(): HTMLCanvasElement | null {
    const { gl, copy } = this;
    if (!copy) return null;
    const { w, h, g } = copy;
    const n = copy.next++;
    if (n < 0) return null;
    const high = Math.ceil(h / STRIPS);
    // The chip counts its rows from the bottom.
    const from = n * high;
    const rows = Math.min(high, h - from);
    const strip = g.createImageData(w, rows);
    const wide = w * 4;
    const px = new Uint8Array(wide * rows);
    gl.bindFramebuffer(gl.FRAMEBUFFER, copy.frame);
    gl.readPixels(0, from, w, rows, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    copy.seen ||= px.some((v, i) => v > 0 && i % 4 < 3);
    for (let y = 0; y < rows; y++) strip.data.set(px.subarray(y * wide, (y + 1) * wide), (rows - 1 - y) * wide);
    g.putImageData(strip, 0, h - from - rows);
    if (from + rows < h) return null;
    this.drop();
    // Taken away in the middle of it, or unable to make the copy, the chip has handed over black.
    return copy.seen && !gl.isContextLost() ? copy.sheet : null;
  }

  /** The chip's own copy is let go. */
  drop() {
    if (!this.copy) return;
    this.gl.deleteFramebuffer(this.copy.frame);
    this.gl.deleteTexture(this.copy.picture);
    this.copy = null;
  }
}
