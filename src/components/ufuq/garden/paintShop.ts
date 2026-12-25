/**
 * Where the garden's images are painted. Shading a rose petal by petal, or a palm under the
 * light of the hour, is slow and careful work, so a worker of its own does it. The page only
 * says what it needs, goes on moving the garden, and lays each image down when it comes.
 * Without a worker the same orders are painted in the page, one in each quiet moment.
 */
import type { Picture } from "@/components/ufuq/garden/canvasKit";
import { paintOrder, type Order, type Painted } from "@/components/ufuq/garden/paintOrders";

export type ShopMessage = { id: number; order: Order } | { forget: number[] };
export type ShopAnswer = { id: number; image: Painted<ImageBitmap> | null };

/** Images kept for whoever asks again: a garden that has lost the graphics chip, or a second window onto it. */
const KEPT_BYTES = 40 * 1024 * 1024;

type Waiting = { id: number; key: string; order: Order; for: object };

export class PaintShop {
  private readonly shelf = new Map<string, Painted | null>();
  private bytes = 0;
  private readonly waiting = new Map<string, Waiting>();
  private readonly byId = new Map<number, Waiting>();
  private worker: Worker | null = null;
  private n = 0;
  private busy = false;
  private readonly told = new Set<() => void>();

  constructor(start: () => Worker | null = spawn) {
    try {
      this.worker = start();
    } catch {
      this.worker = null;
    }
    const { worker } = this;
    if (!worker) return;
    worker.onmessage = ({ data }: MessageEvent<ShopAnswer>) => this.come(data.id, data.image);
    // Its code did not come, or it broke down: everything still wanted is painted here.
    worker.onerror = () => {
      this.worker = null;
      worker.terminate();
      this.paintHere();
    };
  }

  /** A worker paints, and the page is never held up. */
  get apart(): boolean {
    return Boolean(this.worker);
  }

  /** The image of this name; undefined while it is on its way, null where it cannot be painted. `who` wants it. */
  get(key: string, who: object, order: () => Order): Painted | null | undefined {
    const known = this.shelf.get(key);
    if (known !== undefined || this.waiting.has(key)) return known;
    const w: Waiting = { id: ++this.n, key, order: order(), for: who };
    this.waiting.set(key, w);
    this.byId.set(w.id, w);
    if (this.worker) this.worker.postMessage({ id: w.id, order: w.order } satisfies ShopMessage);
    else this.paintHere();
    return undefined;
  }

  /** What `who` has asked for and not had yet is wanted no more. */
  forget(who: object) {
    const ids: number[] = [];
    for (const w of [...this.waiting.values()]) {
      if (w.for !== who) continue;
      ids.push(w.id);
      this.waiting.delete(w.key);
      this.byId.delete(w.id);
    }
    if (ids.length) this.worker?.postMessage({ forget: ids } satisfies ShopMessage);
  }

  /** Calls `fn` whenever an image has come. */
  onCome(fn: () => void): () => void {
    this.told.add(fn);
    return () => this.told.delete(fn);
  }

  private come(id: number, image: Painted | null) {
    const w = this.byId.get(id);
    if (!w) {
      // Wanted no more since it was begun.
      if (image && "close" in image.canvas) image.canvas.close();
      return;
    }
    this.byId.delete(id);
    this.waiting.delete(w.key);
    this.shelf.set(w.key, image);
    this.bytes += sizeOf(image?.canvas);
    for (const [key, old] of this.shelf) {
      if (this.bytes <= KEPT_BYTES || key === w.key) break;
      this.shelf.delete(key);
      this.bytes -= sizeOf(old?.canvas);
    }
    for (const fn of this.told) fn();
  }

  /** One at a time, each in a quiet moment. */
  private paintHere() {
    if (this.busy || this.worker) return;
    const next = this.byId.values().next().value;
    if (!next) return;
    this.busy = true;
    quiet(() => {
      const done = (image: Painted | null) => {
        this.busy = false;
        this.come(next.id, image);
        this.paintHere();
      };
      paintOrder(next.order).then((r) => done(r && (r.kept ? { ...r.image, canvas: copied(r.image.canvas) } : r.image)), () => done(null));
    });
  }
}

const sizeOf = (p: Picture | undefined) => (p ? p.width * p.height * 4 : 0);

function copied(from: Picture): Picture {
  const canvas = document.createElement("canvas");
  canvas.width = from.width;
  canvas.height = from.height;
  canvas.getContext("2d")?.drawImage(from, 0, 0);
  return canvas;
}

function quiet(fn: () => void) {
  if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout: 200 });
  else setTimeout(fn, 20);
}

function spawn(): Worker | null {
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return null;
  // Safari knew the canvas before it could draw on it in a worker.
  if (!new OffscreenCanvas(1, 1).getContext("2d")) return null;
  return new Worker(new URL("./paintWorker.ts", import.meta.url), { type: "module", name: "garden-paint" });
}

let shop: PaintShop | null = null;
/** The one shop, for the garden and the bed of «السبحة» alike. Opened when first asked for. */
export const paintShop = (): PaintShop => (shop ??= new PaintShop());
