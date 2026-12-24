/// <reference lib="webworker" />
/** Paints the garden's images one after the other, away from the page (paintShop.ts). */
import { paintByProcessor } from "@/components/ufuq/garden/canvasKit";
import { loadModels } from "@/components/ufuq/garden/gardenModels";
import { paintOrder, type Order } from "@/components/ufuq/garden/paintOrders";
import type { ShopAnswer, ShopMessage } from "@/components/ufuq/garden/paintShop";

// Nothing here is ever shown: the graphics chip is left to the page.
paintByProcessor();
// They are read while the page is still opening.
void loadModels();

const queue: Array<{ id: number; order: Order }> = [];
let busy = false;

self.onmessage = (event: MessageEvent<ShopMessage>) => {
  if (event.origin && event.origin !== self.location.origin) return;
  const m = event.data;
  if (!m || typeof m !== "object") return;
  if ("forget" in m) {
    const gone = new Set(m.forget);
    for (let i = queue.length - 1; i >= 0; i--) if (gone.has(queue[i]!.id)) queue.splice(i, 1);
    return;
  }
  queue.push(m);
  if (!busy) void work();
};

async function work() {
  busy = true;
  for (let next = queue.shift(); next; next = queue.shift()) {
    const answer: ShopAnswer = { id: next.id, image: null };
    try {
      const done = await paintOrder(next.order);
      if (done) {
        const canvas = done.image.canvas as OffscreenCanvas;
        answer.image = { ...done.image, canvas: done.kept ? await createImageBitmap(canvas) : canvas.transferToImageBitmap() };
      }
    } catch {
      // It goes without: the garden asks no more for it.
    }
    self.postMessage(answer, answer.image ? [answer.image.canvas] : []);
    // A moment to hear what is wanted no more.
    await new Promise((r) => setTimeout(r, 0));
  }
  busy = false;
}
