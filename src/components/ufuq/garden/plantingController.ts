/**
 * Runs the planting bed on the graphics chip where the garden is drawn there too
 * (sky/skyTrial.ts); otherwise in a Web Worker, or in the page where there is none.
 */
import { PlantingBed, type BedOptions } from "@/components/ufuq/garden/PlantingBed";
import type { BedMessage } from "@/components/ufuq/garden/plantingWorker";
import { loadModel } from "@/components/ufuq/garden/gardenModels";
import { GardenWatch, drawsInPage, rememberToDrawInPage } from "@/components/ufuq/garden/gardenWatch";
import { canDrawOffThread } from "@/components/ufuq/garden/gardenWarm";
import { BedChip } from "@/components/ufuq/garden/chip/BedChip";
import { paintShop } from "@/components/ufuq/garden/paintShop";
import { skyFailed, skyWorthTrying } from "@/components/ufuq/garden/sky/skyTrial";

export type BedController = Pick<PlantingBed, "setOptions" | "dhikr" | "touch" | "start" | "stop" | "destroy"> & {
  resize(w: number, h: number): void;
};

const dpr = () => globalThis.devicePixelRatio || 1;

const controls = (bed: PlantingBed): BedController => ({
  resize: (w, h) => bed.resize(w, h, dpr()),
  setOptions: (o) => bed.setOptions(o),
  dhikr: (blooms, counts) => bed.dhikr(blooms, counts),
  touch: (x, y, v) => bed.touch(x, y, v),
  start: () => bed.start(),
  stop: () => bed.stop(),
  destroy: () => bed.destroy(),
});

function onTheChip(canvas: HTMLCanvasElement, opts: BedOptions, w: number, h: number, onLost?: () => void, onShown?: () => void): BedController | null {
  const screen = skyWorthTrying() ? BedChip.on(canvas, paintShop()) : null;
  if (!screen) return null;
  const bed = new PlantingBed(screen, opts);
  bed.onShown = onShown ?? null;
  let gone = false;
  // Phones take the chip back from an app that is out of sight: the bed is made anew on a fresh canvas.
  canvas.addEventListener("webglcontextlost", () => { if (!gone) onLost?.(); });
  bed.resize(w, h, dpr());
  bed.start();
  return { ...controls(bed), destroy: () => {
    gone = true;
    bed.destroy();
  } };
}

export function createBedController(canvas: HTMLCanvasElement, opts: BedOptions, w: number, h: number, onFrozen?: () => void, onShown?: () => void): BedController | null {
  try {
    const bed = onTheChip(canvas, opts, w, h, onFrozen, onShown);
    if (bed) return bed;
  } catch {
    // This chip cannot do it, and a canvas once given to it is of no other use: start again without it.
    skyFailed();
    onFrozen?.();
    return null;
  }
  if (canDrawOffThread() && !drawsInPage()) {
    try {
      const worker = new Worker(new URL("./plantingWorker.ts", import.meta.url), { type: "module", name: "planting" });
      const off = canvas.transferControlToOffscreen();
      const send = (m: BedMessage, transfer: Transferable[] = []) => worker.postMessage(m, transfer);
      const watch = new GardenWatch(() => {
        rememberToDrawInPage();
        onFrozen?.();
      });
      worker.onmessage = (event: MessageEvent<number | "shown">) => {
        if (event.data === "shown") onShown?.();
        else watch.beat(event.data);
      };
      let started = true;
      let live = opts.live;
      let watching = false;
      const pulse = () => {
        if (watching === (started && live)) return;
        watching = started && live;
        watch.moving(watching);
      };
      send({ type: "init", canvas: off, opts, w, h, dpr: dpr() }, [off]);
      pulse();
      return {
        resize: (nw, nh) => send({ type: "resize", w: nw, h: nh, dpr: dpr() }),
        setOptions: (o) => {
          send({ type: "options", opts: o });
          live = o.live ?? live;
          pulse();
        },
        dhikr: (blooms, counts) => send({ type: "dhikr", blooms, counts }),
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
  const bed = PlantingBed.create(canvas, opts);
  if (!bed) return null;
  bed.onShown = onShown ?? null;
  bed.expect(loadModel("mosque"));
  bed.resize(w, h, dpr());
  bed.start();
  return controls(bed);
}
