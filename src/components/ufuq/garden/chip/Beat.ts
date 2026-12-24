/**
 * Pictures at an even pace, thirty a second. A timer wakes a moment before one is due and the
 * screen's own beat does the rest: to be called for every step of the screen, only to find
 * that nothing is due yet, costs a phone more than the drawing does.
 */
const EVERY = 33;
const EARLY = 8;

export class Beat {
  private raf = 0;
  private timer = 0;
  private last = 0;
  private on = false;

  /** `draw` is given the milliseconds since the last picture; 0 for the first. */
  constructor(private readonly draw: (since: number) => void) {}

  start() {
    if (this.on) return;
    this.on = true;
    this.last = 0;
    this.ask();
  }

  stop() {
    this.on = false;
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.timer);
  }

  private ask() {
    this.raf = requestAnimationFrame((now) => {
      if (!this.on) return;
      const since = this.last ? now - this.last : 0;
      this.last = now;
      this.draw(since);
      if (this.on) this.timer = window.setTimeout(() => this.ask(), Math.max(0, now + EVERY - EARLY - performance.now()));
    });
  }
}
