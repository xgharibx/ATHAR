/**
 * The garden's images as the graphics chip holds them: many small ones on a few large
 * sheets, each sent there once, the first time it is laid down. A chip draws a thousand
 * pieces of one sheet as quickly as one; changing from image to image is what costs it time.
 *
 * Every light has sheets of its own. When a new light has taken over, those of the last are
 * let go together, and what is still wanted from them is sent again when it is next used.
 */
import type { Picture } from "@/components/ufuq/garden/canvasKit";

/** A sheet's size in points: room for all of a day's flowers under one light. Every phone takes one this large. */
const WIDE = 2048;
const HIGH = 2048;
/** Clear points between two images, so neither colours the edge of the other. */
const GAP = 2;
/** An image larger than this has a sheet of its own. */
const LARGE = 1000;

type Shelf = { y: number; h: number; x: number };
type Sheet = { texture: WebGLTexture; w: number; h: number; shelves: Shelf[]; end: number; era: number; gone: boolean };
/** Where an image lies. */
export type Place = { sheet: Sheet; x: number; y: number; w: number; h: number };

export class Sheets {
  private readonly places = new WeakMap<Picture, Place>();
  private sheets: Sheet[] = [];
  private era = 0;
  /** Whether this browser hands over a finished bitmap with its clear parts as the chip wants them. Asked once. */
  private bitmapsAreReady: boolean | null = null;

  constructor(private readonly gl: WebGLRenderingContext) {}

  /** Where this image lies; it is sent to the chip if it is not there. */
  of(picture: Picture): Place {
    const known = this.places.get(picture);
    if (known && !known.sheet.gone) return known;
    const place = this.room(Math.max(1, picture.width), Math.max(1, picture.height));
    this.places.set(picture, place);
    this.send(place, picture);
    return place;
  }

  /** This image has been painted over: it is sent again, to the same place. */
  changed(picture: Picture) {
    const known = this.places.get(picture);
    if (known && !known.sheet.gone && known.w === picture.width && known.h === picture.height) this.send(known, picture);
    else this.places.delete(picture);
  }

  /** What is sent from now on belongs to the next light. */
  turnPage() {
    this.era += 1;
  }

  /** This one goes on into the next light. */
  keep(place: Place) {
    place.sheet.era = this.era;
  }

  /** The last light is out of sight: its sheets are let go, all but the picture it leaves by. */
  letGoOfOld(kept?: { goOn(): void }) {
    kept?.goOn();
    this.sheets = this.sheets.filter((s) => {
      if (s.era === this.era) return true;
      this.drop(s);
      return false;
    });
  }

  /** An empty image for the chip itself to draw on. */
  blank(w: number, h: number): Place {
    const sheet = this.sheet(w, h);
    return { sheet, x: 0, y: 0, w, h };
  }

  forget(place: Place) {
    this.sheets = this.sheets.filter((s) => s !== place.sheet);
    this.drop(place.sheet);
  }

  destroy() {
    for (const s of this.sheets) this.drop(s);
    this.sheets = [];
  }

  private drop(sheet: Sheet) {
    if (sheet.gone) return;
    sheet.gone = true;
    this.gl.deleteTexture(sheet.texture);
  }

  /** A free place of this size: on the lowest shelf it fits, or on a new one. */
  private room(w: number, h: number): Place {
    if (w > LARGE || h > LARGE) {
      const sheet = this.sheet(w, h);
      return { sheet, x: 0, y: 0, w, h };
    }
    for (const sheet of this.sheets) {
      if (sheet.era !== this.era || !sheet.shelves) continue;
      const found = this.shelfOf(sheet, w, h);
      if (found) return found;
    }
    return this.shelfOf(this.sheet(WIDE, HIGH, true), w, h)!;
  }

  private shelfOf(sheet: Sheet, w: number, h: number): Place | null {
    if (sheet.w !== WIDE || sheet.h !== HIGH) return null;
    let best: Shelf | null = null;
    for (const s of sheet.shelves) {
      // Not a high shelf for something low: the room over it would be lost.
      if (s.x + w > sheet.w || s.h < h || s.h > h * 1.5 + 8) continue;
      if (!best || s.h < best.h) best = s;
    }
    if (!best) {
      if (sheet.end + h > sheet.h) return null;
      best = { y: sheet.end, h, x: 0 };
      sheet.shelves.push(best);
      sheet.end += h + GAP;
    }
    const place = { sheet, x: best.x, y: best.y, w, h };
    best.x += w + GAP;
    return place;
  }

  private sheet(w: number, h: number, shared = false): Sheet {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, gl.CLAMP_TO_EDGE);
    const sheet: Sheet = { texture, w, h, shelves: [], end: shared ? 0 : h, era: this.era, gone: false };
    this.sheets.push(sheet);
    return sheet;
  }

  private send(place: Place, picture: Picture) {
    const { gl } = this;
    const bitmap = typeof ImageBitmap !== "undefined" && picture instanceof ImageBitmap;
    if (bitmap && this.bitmapsAreReady === null) this.bitmapsAreReady = this.askAboutBitmaps();
    const image = bitmap && !this.bitmapsAreReady ? redrawn(picture) : picture;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, place.sheet.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, place.x, place.y, gl.RGBA, gl.UNSIGNED_BYTE, image as TexImageSource);
  }

  /**
   * A bitmap keeps its colours as they are, or already dimmed by how clear each point is, and
   * browsers have not always agreed which of the two reaches the chip. Send one half-clear red
   * point and look: dimmed is right.
   */
  private askAboutBitmaps(): boolean {
    const { gl } = this;
    try {
      const canvas = new OffscreenCanvas(1, 1);
      const g = canvas.getContext("2d")!;
      g.fillStyle = "rgba(255,0,0,0.5)";
      g.fillRect(0, 0, 1, 1);
      const texture = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas.transferToImageBitmap());
      const frame = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      const px = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(frame);
      gl.deleteTexture(texture);
      return Math.abs(px[0]! - 128) < 8 && Math.abs(px[3]! - 128) < 8;
    } catch {
      return false;
    }
  }
}

function redrawn(picture: ImageBitmap): Picture {
  const canvas = document.createElement("canvas");
  canvas.width = picture.width;
  canvas.height = picture.height;
  canvas.getContext("2d")?.drawImage(picture, 0, 0);
  return canvas;
}
