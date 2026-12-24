/// <reference lib="webworker" />
/**
 * The garden, drawn in a Web Worker: the page's thread stays free for taps,
 * scrolling and navigation while the palm sways and the flowers open.
 */
import { Heartbeat } from "@/components/ufuq/garden/gardenWatch";
import { GardenEngine, type GardenOptions } from "@/components/ufuq/garden/GardenEngine";
import { loadModels } from "@/components/ufuq/garden/gardenModels";

export type GardenMessage =
  | { type: "init"; bg: OffscreenCanvas; fg: OffscreenCanvas; opts: GardenOptions; w: number; h: number; dpr: number }
  | { type: "resize"; w: number; h: number; dpr: number }
  | { type: "options"; opts: Partial<GardenOptions> }
  | { type: "held"; on: boolean }
  | { type: "touch"; x: number; y: number; v: number }
  | { type: "start" }
  | { type: "stop" }
  | { type: "destroy" };

let engine: GardenEngine | null = null;
const heart = new Heartbeat((held) => self.postMessage(held));
// A worker started ahead of the garden (gardenWarm.ts) has its models by the time it is needed.
const models = loadModels();

self.onmessage = (event: MessageEvent<GardenMessage>) => {
  // A dedicated worker only hears the page that started it (its messages carry
  // no origin); anything that names another origin is not ours.
  if (event.origin && event.origin !== self.location.origin) return;
  const m = event.data;
  if (!m || typeof m !== "object" || typeof m.type !== "string") return;
  switch (m.type) {
    case "init":
      engine = GardenEngine.create(m.bg, m.fg, m.opts);
      if (engine) engine.onFrame = () => heart.frame();
      if (engine) engine.onShown = () => self.postMessage("shown");
      if (engine) engine.onTurn = (seconds) => self.postMessage({ turn: seconds });
      engine?.expect(models);
      engine?.resize(m.w, m.h, m.dpr);
      engine?.start();
      break;
    case "resize":
      engine?.resize(m.w, m.h, m.dpr);
      break;
    case "options":
      engine?.setOptions(m.opts);
      break;
    case "held":
      if (!m.on) heart.rest();
      engine?.setHeld(m.on);
      break;
    case "touch":
      engine?.touch(m.x, m.y, m.v);
      break;
    case "start":
      heart.rest();
      engine?.start();
      break;
    case "stop":
      engine?.stop();
      break;
    case "destroy":
      engine?.destroy();
      engine = null;
      self.close();
      break;
  }
};
