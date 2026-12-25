/**
 * A place for something that is costly to start (a sky drawn by the graphics
 * chip) and belongs to a part of the page. That part goes out of sight when
 * another page is opened over it, and is often come back to a moment later
 * (src/components/KeptScreens.tsx): it is put to rest here and taken up again,
 * and ends only when nobody has come for a while.
 */
const REST_MS = 60_000;

export class Resting<T> {
  private held: { it: T; timer: ReturnType<typeof setTimeout> } | null = null;

  constructor(private readonly end: (it: T) => void) {}

  put(it: T): void {
    this.drop();
    this.held = { it, timer: setTimeout(() => this.drop(), REST_MS) };
  }

  /** What rests here, if anything still does. One that no longer `fits` ends. */
  take(fits: (it: T) => boolean = () => true): T | null {
    const { held } = this;
    if (!held) return null;
    clearTimeout(held.timer);
    this.held = null;
    if (fits(held.it)) return held.it;
    this.end(held.it);
    return null;
  }

  /** Ends what rests here. */
  drop(): void {
    this.take(() => false);
  }
}
