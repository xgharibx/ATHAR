/**
 * Watches a garden drawn in a worker. On some Android phones the graphics chip
 * leaves the worker waiting for seconds, or for good, and the garden stands
 * frozen. The worker tells the page it is alive as it draws, and how long it was
 * kept waiting; when it falls silent while it should be moving, or is held up
 * again and again, the garden is started again drawn in the page itself, and
 * stays so on this phone.
 */
const PAGE_KEY = "athar_garden_in_page_v1";
/** How often the worker says it is alive. */
export const BEAT_MS = 500;
/** Silence that counts as a freeze. */
export const SILENT_MS = 3000;
/** Before its first picture the worker may still be loading, on a slow connection. */
export const FIRST_MS = 12000;
const LOOK_MS = 1000;
/** A picture this late, on a phone whose others come quickly, was held up. */
export const STALL_MS = 700;
/** So many of them within this long are a freeze too. */
export const STALLS = 3;
const STALLS_WITHIN_MS = 30000;

/**
 * In the worker: call `frame` with every picture. Every BEAT_MS it sends how
 * long the worker was held up since the last time, or 0. A phone that is slow
 * all the time is not held up: its usual pace is what it is measured by.
 */
export class Heartbeat {
  private last = 0;
  private sent = 0;
  private usual = 60;
  private held = 0;

  constructor(private readonly send: (held: number) => void) {}

  frame(now = performance.now()) {
    if (this.last) {
      const gap = now - this.last;
      if (gap > Math.max(STALL_MS, this.usual * 5)) this.held = Math.max(this.held, gap);
      this.usual += (Math.min(gap, STALL_MS * 2) - this.usual) * 0.12;
    }
    this.last = now;
    if (now - this.sent < BEAT_MS) return;
    this.sent = now;
    this.send(Math.round(this.held));
    this.held = 0;
  }

  /** It rested because it was told to. */
  rest() {
    this.last = 0;
  }
}

/** The frozen picture fades away as the garden that takes its place fades in, so nothing goes dark between them. */
export function fadeFrozen(...canvases: HTMLCanvasElement[]): void {
  for (const canvas of canvases) {
    const gone = () => canvas.remove();
    if (typeof canvas.animate !== "function") gone();
    else canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, delay: 500, fill: "both" }).finished.then(gone, gone);
  }
}

/** A garden whose first picture does not come is shown all the same, after this long. */
const SHOW_MS = 5000;

/**
 * Keep new canvases out of sight until their first picture is on them, and what
 * `froze` before them in its place until then. Call what it returns when the
 * picture is there: the new ones fade in, and the frozen picture away.
 */
export function arrive(fresh: HTMLCanvasElement[], froze: HTMLCanvasElement[] = []): () => void {
  const show = (on: boolean) => {
    for (const { style } of fresh) {
      style.visibility = on ? "" : "hidden";
      style.animationPlayState = on ? "" : "paused";
    }
  };
  show(false);
  let shown = false;
  const arrived = () => {
    if (shown) return;
    shown = true;
    window.clearTimeout(timer);
    show(true);
    fadeFrozen(...froze);
  };
  const timer = window.setTimeout(arrived, SHOW_MS);
  return arrived;
}

export function drawsInPage(): boolean {
  try {
    return localStorage.getItem(PAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function rememberToDrawInPage(): void {
  try {
    localStorage.setItem(PAGE_KEY, "1");
  } catch {
    // Only for this visit, then.
  }
}

export class GardenWatch {
  private heard = 0;
  private alive = false;
  private looked = 0;
  private timer = 0;
  private stalls: number[] = [];

  constructor(private readonly frozen: () => void) {}

  /** The worker is alive; `held`: how long it was held up, in milliseconds. */
  beat(held = 0) {
    const now = performance.now();
    this.heard = now;
    this.alive = true;
    if (!held || !this.timer) return;
    this.stalls = [...this.stalls.filter((at) => now - at < STALLS_WITHIN_MS), now];
    if (this.stalls.length < STALLS) return;
    this.stalls = [];
    this.moving(false);
    this.frozen();
  }

  /** Whether the garden should be moving now. */
  moving(on: boolean) {
    window.clearInterval(this.timer);
    this.timer = 0;
    if (!on) return;
    this.heard = this.looked = performance.now();
    this.timer = window.setInterval(() => this.look(), LOOK_MS);
  }

  private look() {
    const now = performance.now();
    const asleep = document.hidden || now - this.looked > LOOK_MS * 2;
    this.looked = now;
    if (asleep) {
      // The page itself was busy or away: its own silence is not the worker's.
      this.heard = now;
      return;
    }
    if (now - this.heard < (this.alive ? SILENT_MS : FIRST_MS)) return;
    this.moving(false);
    this.frozen();
  }
}
