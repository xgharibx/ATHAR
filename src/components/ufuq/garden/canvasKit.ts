/**
 * Canvases that work both in the page and in a Web Worker, so the garden can
 * be drawn off the main thread (gardenWorker.ts) and taps never wait on it.
 */
export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** Something painted: still on its canvas, or handed over as a finished bitmap (paintShop.ts). */
export type Picture = AnyCanvas | ImageBitmap;

export function newCanvas(w: number, h: number): AnyCanvas {
  const width = Math.max(1, Math.round(w));
  const height = Math.max(1, Math.round(h));
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    return c;
  }
  return new OffscreenCanvas(width, height);
}

/**
 * On Android, images are prepared by the processor and only the canvas on the
 * screen is drawn by the graphics chip: going back and forth between the two is
 * what holds a worker up there. Elsewhere the browser chooses, and on an iPhone
 * it must: an image kept by the processor is sent to the chip at every use.
 */
let byProcessor = /android/i.test(globalThis.navigator?.userAgent ?? "");

/** Where images are only painted, and never shown (paintWorker.ts), the graphics chip is left alone altogether. */
export function paintByProcessor(): void {
  byProcessor = true;
}

export function context2d(canvas: AnyCanvas, options?: CanvasRenderingContext2DSettings): Ctx2D | null {
  return (canvas as HTMLCanvasElement).getContext("2d", { willReadFrequently: byProcessor, ...options }) as Ctx2D | null;
}

/** For a canvas that is shown on the screen. */
export function screenContext(canvas: AnyCanvas, options?: CanvasRenderingContext2DSettings): Ctx2D | null {
  return context2d(canvas, { ...options, willReadFrequently: false });
}

type FrameCallback = (time: number) => void;

/** requestAnimationFrame where it exists (the page, and workers in modern browsers), a timer otherwise. */
export function requestFrame(cb: FrameCallback): number {
  if (typeof requestAnimationFrame === "function") return requestAnimationFrame(cb);
  return setTimeout(() => cb(performance.now()), 16) as unknown as number;
}

export function cancelFrame(id: number): void {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
  else clearTimeout(id);
}
