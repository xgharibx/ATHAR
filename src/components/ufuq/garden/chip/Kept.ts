/** A picture the chip draws for itself, clear where nothing is laid down, to be laid over another as one thing. */
import { clamp } from "@/components/ufuq/garden/gardenNoise";
import type { Brush } from "@/components/ufuq/garden/chip/Brush";
import type { Place, Sheets } from "@/components/ufuq/garden/chip/Sheets";

export class Kept {
  private on: { place: Place; frame: WebGLFramebuffer } | null = null;

  constructor(private readonly gl: WebGLRenderingContext, private readonly sheets: Sheets) {}

  /** Draw it. The page's own frame is not in use when this returns. */
  take(brush: Brush, w: number, h: number, dpr: number, draw: () => void) {
    const { gl } = this;
    const wide = Math.round(w * dpr);
    const high = Math.round(h * dpr);
    if (this.on && (this.on.place.w !== wide || this.on.place.h !== high)) this.drop();
    if (!this.on) {
      const place = this.sheets.blank(wide, high);
      const frame = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, place.sheet.texture, 0);
      this.on = { place, frame };
    }
    brush.begin(w, h, dpr);
    draw();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.on.frame);
    gl.viewport(0, 0, wide, high);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    brush.end();
  }

  /** Lay it over a page of this size. What the chip drew itself stands on its head. */
  lay(brush: Brush, w: number, h: number, alpha: number) {
    if (!this.on) return;
    const { place } = this.on;
    brush.save();
    brush.globalAlpha = clamp(alpha);
    brush.piece(place, 0, place.h, place.w, -place.h, 0, 0, w, h);
    brush.restore();
  }

  /** It is wanted under the next light too. */
  goOn() {
    if (this.on) this.sheets.keep(this.on.place);
  }

  drop() {
    if (!this.on) return;
    this.gl.deleteFramebuffer(this.on.frame);
    this.sheets.forget(this.on.place);
    this.on = null;
  }
}
