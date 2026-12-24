/** The window of «السبحة» on the graphics chip: what PlantingBed.ts draws on where the phone has one that can. */
import type { BedScreen } from "@/components/ufuq/garden/PlantingBed";
import type { MeadowChip } from "@/components/ufuq/garden/meadow";
import { COLUMN, EDGE, SHADES } from "@/components/ufuq/garden/meadow";
import type { PaintShop } from "@/components/ufuq/garden/paintShop";
import type { Pen } from "@/components/ufuq/garden/pen";
import { Blooms } from "@/components/ufuq/garden/chip/Blooms";
import { Brush } from "@/components/ufuq/garden/chip/Brush";
import { Kept } from "@/components/ufuq/garden/chip/Kept";
import { Recipe } from "@/components/ufuq/garden/chip/programs";
import { Sheets } from "@/components/ufuq/garden/chip/Sheets";
import { Turf } from "@/components/ufuq/garden/chip/Turf";

/** It melts into the card at its top and its foot. As a mask of the page's, this was one more picture to put together for each step of a scroll. */
const EDGE_VERTEX = `
attribute vec2 a;
varying float y;
void main() {
  y = 0.5 - a.y * 0.5;
  gl_Position = vec4(a, 0.0, 1.0);
}`;
const EDGE_FRAGMENT = `precision mediump float;
varying float y;
void main() { gl_FragColor = vec4(clamp(y / 0.26, 0.0, 1.0) * clamp((1.0 - y) / 0.22, 0.0, 1.0)); }`;

export class BedChip implements BedScreen {
  readonly chip: MeadowChip;
  private readonly sheets: Sheets;
  private readonly brush: Brush;
  private readonly turf: Turf;
  private readonly blooms: Blooms;
  private readonly before: Kept;
  private readonly edge: Recipe;
  private readonly corners: WebGLBuffer;
  private w = 1;
  private h = 1;
  private dpr = 1;

  /** Null where the phone has no graphics chip for it. */
  static on(canvas: HTMLCanvasElement, shop: PaintShop): BedChip | null {
    try {
      const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
      return gl && !gl.isContextLost() ? new BedChip(canvas, gl, shop) : null;
    } catch {
      return null;
    }
  }

  private constructor(private readonly canvas: HTMLCanvasElement, private readonly gl: WebGLRenderingContext, shop: PaintShop) {
    this.sheets = new Sheets(gl);
    this.brush = new Brush(gl, this.sheets);
    this.turf = new Turf(gl, COLUMN, EDGE, SHADES);
    this.blooms = new Blooms(gl, this.sheets, COLUMN, EDGE);
    this.before = new Kept(gl, this.sheets);
    this.edge = new Recipe(gl, EDGE_VERTEX, EDGE_FRAGMENT, ["a"]);
    this.corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.chip = { turf: this.turf, blooms: this.blooms, shop };
  }

  resize(w: number, h: number, dpr: number) {
    Object.assign(this, { w, h, dpr });
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  show(draw: (g: Pen) => void) {
    const { gl, brush, canvas, w, h, dpr } = this;
    brush.begin(w, h, dpr);
    draw(brush);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    brush.end();
    gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
    gl.useProgram(this.edge.ready.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  keep(draw: (g: Pen) => void) {
    const { brush, before, w, h, dpr } = this;
    before.take(brush, w, h, dpr, () => draw(brush));
    return { lay: (_: Pen, alpha: number) => before.lay(brush, w, h, alpha), drop: () => before.drop() };
  }

  nextLight() {
    this.sheets.turnPage();
  }

  lastLightGone() {
    this.sheets.letGoOfOld();
  }

  destroy() {
    this.before.drop();
    this.blooms.destroy();
    this.turf.destroy();
    this.brush.destroy();
    this.sheets.destroy();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
