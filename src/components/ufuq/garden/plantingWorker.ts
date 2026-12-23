/// <reference lib="webworker" />
/** The planting bed, drawn in a Web Worker so counting never waits on it. */
import { Heartbeat } from "@/components/ufuq/garden/gardenWatch";
import { PlantingBed, type BedOptions } from "@/components/ufuq/garden/PlantingBed";
import { loadModel } from "@/components/ufuq/garden/gardenModels";

export type BedMessage =
  | { type: "init"; canvas: OffscreenCanvas; opts: BedOptions; w: number; h: number; dpr: number }
  | { type: "resize"; w: number; h: number; dpr: number }
  | { type: "options"; opts: Partial<BedOptions> }
  | { type: "dhikr"; blooms: number; counts: number }
  | { type: "touch"; x: number; y: number; v: number }
  | { type: "start" }
  | { type: "stop" }
  | { type: "destroy" };

let bed: PlantingBed | null = null;
const heart = new Heartbeat((held) => self.postMessage(held));
const mosque = loadModel("mosque");

self.onmessage = (event: MessageEvent<BedMessage>) => {
  if (event.origin && event.origin !== self.location.origin) return;
  const m = event.data;
  if (!m || typeof m !== "object" || typeof m.type !== "string") return;
  switch (m.type) {
    case "init":
      bed = PlantingBed.create(m.canvas, m.opts);
      if (bed) bed.onFrame = () => heart.frame();
      if (bed) bed.onShown = () => self.postMessage("shown");
      bed?.expect(mosque);
      bed?.resize(m.w, m.h, m.dpr);
      bed?.start();
      break;
    case "resize":
      bed?.resize(m.w, m.h, m.dpr);
      break;
    case "options":
      bed?.setOptions(m.opts);
      break;
    case "dhikr":
      bed?.dhikr(m.blooms, m.counts);
      break;
    case "touch":
      bed?.touch(m.x, m.y, m.v);
      break;
    case "start":
      heart.rest();
      bed?.start();
      break;
    case "stop":
      bed?.stop();
      break;
    case "destroy":
      bed?.destroy();
      bed = null;
      self.close();
      break;
  }
};
