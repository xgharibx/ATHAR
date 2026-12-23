/**
 * Runs the garden where it costs the page least: in a Web Worker with an
 * OffscreenCanvas (iOS 16.4+, Android's WebView, modern browsers), or in the
 * page itself where that is not available. Same garden either way.
 */
import { GardenEngine, type GardenOptions } from "@/components/ufuq/garden/GardenEngine";
import type { GardenMessage } from "@/components/ufuq/garden/gardenWorker";
import { loadModels } from "@/components/ufuq/garden/gardenModels";
import { GardenWatch, drawsInPage, rememberToDrawInPage } from "@/components/ufuq/garden/gardenWatch";
import { canDrawOffThread, takeGardenWorker } from "@/components/ufuq/garden/gardenWarm";

export type GardenController = {
  readonly offThread: boolean;
  resize(w: number, h: number): void;
  setOptions(opts: Partial<GardenOptions>): void;
  setScroll(y: number): void;
  touch(x: number, y: number, v: number): void;
  start(): void;
  stop(): void;
  destroy(): void;
};

export type GardenEvents = {
  /** The worker stands still, and another garden must take its place. */
  frozen?: () => void;
  /** The first picture is there. */
  shown?: () => void;
  /** The old light begins to fade, over so many seconds. */
  turned?: (seconds: number) => void;
};

function dpr(): number {
  return globalThis.devicePixelRatio || 1;
}

export function createGardenController(bg: HTMLCanvasElement, fg: HTMLCanvasElement, opts: GardenOptions, w: number, h: number, on: GardenEvents = {}): GardenController | null {
  if (canDrawOffThread() && !drawsInPage()) {
    try {
      const worker = takeGardenWorker();
      const bgOff = bg.transferControlToOffscreen();
      const fgOff = fg.transferControlToOffscreen();
      const send = (m: GardenMessage, transfer: Transferable[] = []) => worker.postMessage(m, transfer);
      const watch = new GardenWatch(() => {
        rememberToDrawInPage();
        on.frozen?.();
      });
      worker.onmessage = ({ data }: MessageEvent<number | "shown" | { turn: number }>) => {
        if (data === "shown") on.shown?.();
        else if (typeof data === "number") watch.beat(data);
        else on.turned?.(data.turn);
      };
      let started = true;
      let live = opts.live;
      let watching = false;
      const pulse = () => {
        if (watching === (started && live)) return;
        watching = started && live;
        watch.moving(watching);
      };
      send({ type: "init", bg: bgOff, fg: fgOff, opts, w, h, dpr: dpr() }, [bgOff, fgOff]);
      // Scroll arrives often; one message a frame is plenty.
      let pendingScroll: number | null = null;
      pulse();
      return {
        offThread: true,
        resize: (nw, nh) => send({ type: "resize", w: nw, h: nh, dpr: dpr() }),
        setOptions: (o) => {
          send({ type: "options", opts: o });
          live = o.live ?? live;
          pulse();
        },
        setScroll: (y) => {
          if (pendingScroll === null) {
            requestAnimationFrame(() => {
              if (pendingScroll !== null) send({ type: "scroll", y: pendingScroll });
              pendingScroll = null;
            });
          }
          pendingScroll = y;
        },
        touch: (x, y, v) => send({ type: "touch", x, y, v }),
        start: () => {
          send({ type: "start" });
          started = true;
          pulse();
        },
        stop: () => {
          send({ type: "stop" });
          started = false;
          pulse();
        },
        destroy: () => {
          watch.moving(false);
          send({ type: "destroy" });
          window.setTimeout(() => worker.terminate(), 200);
        },
      };
    } catch {
      // Fall through to drawing in the page.
    }
  }
  const engine = GardenEngine.create(bg, fg, opts);
  if (!engine) return null;
  engine.onShown = on.shown ?? null;
  engine.onTurn = on.turned ?? null;
  engine.expect(loadModels());
  engine.resize(w, h);
  engine.start();
  return {
    offThread: false,
    resize: (nw, nh) => engine.resize(nw, nh),
    setOptions: (o) => engine.setOptions(o),
    setScroll: (y) => engine.setScroll(y),
    touch: (x, y, v) => engine.touch(x, y, v),
    start: () => engine.start(),
    stop: () => engine.stop(),
    destroy: () => engine.destroy(),
  };
}
