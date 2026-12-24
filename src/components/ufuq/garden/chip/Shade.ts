/**
 * The shade over the finished garden: a lens's vignette with a little grading, and the veil
 * that keeps the middle of the page, where people read, calmer than its edges. They were
 * two more layers as large as the screen, which the browser had to lay over the garden for
 * every step of a scroll; here they are the last touch of the same picture.
 *
 * The same gradients are in ufuq.css (.u-garden-grade, .u-garden-veil), for a garden the
 * browser draws.
 */
import { lerp, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { Layout, Recipe } from "@/components/ufuq/garden/chip/programs";

export type ShadeLook = {
  night: boolean;
  /** The page's own colour, which the veil is made of. */
  page: Rgb;
  /** How strong the veil is across the middle, 0 → 1. */
  veil: number;
  /** The side the greeting stands on is calmed a little more: 1 for the right, −1 for the left, 0 for neither. */
  side: -1 | 0 | 1;
  /** Mist among the trees where words stand on no card (useOpenWords.ts): from where, to where, and how thick. */
  mist: readonly [top: number, bottom: number, thick: number];
};
export const NO_MIST: ShadeLook["mist"] = [0, 0, 0];

const VERTEX = `
attribute vec2 a;
varying vec2 at;
void main() {
  at = vec2(a.x * 0.5 + 0.5, 0.5 - a.y * 0.5);
  gl_Position = vec4(a, 0.0, 1.0);
}`;
const FRAGMENT = `precision highp float;
varying vec2 at;
uniform vec3 page;
uniform float night, veil, side;
uniform vec3 mist;
vec4 over(vec4 under, vec3 c, float a) { return vec4(c * a, a) + under * (1.0 - a); }
void main() {
  float y = at.y;
  // Light from above warms the top by day; the foot of the picture is a little deeper.
  float turn1 = mix(0.35, 0.4, night);
  vec4 o = y < turn1
    ? over(vec4(0.0), mix(vec3(1.0, 0.925, 0.784), vec3(0.157, 0.235, 0.47), night), 0.06 * (1.0 - y / turn1))
    : over(vec4(0.0), mix(vec3(0.039, 0.118, 0.078), vec3(0.0), night), mix(0.08, 0.12, night) * (y - turn1) / (1.0 - turn1));
  vec2 d = (at - vec2(0.5, mix(0.42, 0.4, night))) / vec2(1.3, 0.9);
  float from = mix(0.55, 0.5, night);
  o = over(o, mix(vec3(0.016, 0.039, 0.094), vec3(0.0, 0.0, 0.024), night), mix(0.28, 0.5, night) * clamp((length(d) - from) / (1.0 - from), 0.0, 1.0));
  o = over(o, page, veil * clamp((y - 0.13) / 0.17, 0.0, 1.0) * clamp((0.86 - y) / 0.2, 0.0, 1.0));
  o = over(o, page, mist.z * smoothstep(mist.x - 0.075, mist.x + 0.005, y) * smoothstep(mist.y + 0.08, mist.y - 0.005, y));
  if (side != 0.0) {
    float x = side > 0.0 ? 1.0 - at.x : at.x;
    float calm = x < 0.5 ? mix(0.38, 0.2, x / 0.5) : 0.2 * clamp((0.82 - x) / 0.32, 0.0, 1.0);
    o = over(o, page, abs(side) * calm * clamp((0.55 - y) / 0.165, 0.0, 1.0));
  }
  // So long a slope of so little shade would show as steps: a grain finer than one step hides them.
  gl_FragColor = max(o + (fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403))) - 0.5) / 255.0 * step(0.004, o.a), 0.0);
}`;

export class Shade {
  private readonly recipe: Recipe;
  private readonly corners: WebGLBuffer;

  constructor(private readonly gl: WebGLRenderingContext) {
    this.recipe = new Recipe(gl, VERTEX, FRAGMENT, ["a"]);
    this.corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  }

  prepare() {
    void this.recipe.ready;
  }

  /** `turn`: how far it has come from the shade it had before. */
  draw(from: ShadeLook, to: ShadeLook, turn: number) {
    const { gl } = this;
    const { program, un } = this.recipe.ready;
    const between = (a: number, b: number) => lerp(a, b, turn);
    gl.useProgram(program);
    gl.uniform3f(un.page!, between(from.page[0], to.page[0]) / 255, between(from.page[1], to.page[1]) / 255, between(from.page[2], to.page[2]) / 255);
    gl.uniform1f(un.night!, between(Number(from.night), Number(to.night)));
    gl.uniform1f(un.veil!, between(from.veil, to.veil));
    // It comes and goes where it lies; it does not travel.
    const [a, b] = [from.mist, to.mist];
    gl.uniform3f(un.mist!, a[2] ? between(a[0], b[2] ? b[0] : a[0]) : b[0], a[2] ? between(a[1], b[2] ? b[1] : a[1]) : b[1], between(a[2], b[2]));
    gl.uniform1f(un.side!, from.side * to.side < 0 ? to.side : between(from.side, to.side));
    Layout.none(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.enableVertexAttribArray(0);
    for (const i of [1, 2, 3]) gl.disableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  destroy() {
    this.gl.deleteBuffer(this.corners);
  }
}
