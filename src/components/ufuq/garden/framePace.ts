/**
 * Notices a phone that cannot keep up. Counts the time from frame to frame, not
 * the time the code takes: most of the drawing happens after the code is done,
 * on the graphics chip, where the code cannot see it.
 */
export const FRAME_MS = 32;
/** The longest step a scene takes at once; past it (a sleep, a hidden page) time is let go. */
export const LONGEST_STEP = 0.5;

export class FramePace {
  private late = 0;
  private seen = 0;

  /** `since`: milliseconds from the last frame. True when it is time to draw less. */
  slow(since: number): boolean {
    this.seen += 1;
    // The first frames also paint the scene, and a gap this long is a pause, not a slow frame.
    if (this.seen < 20 || since > 1500) return false;
    this.late = since > 52 ? this.late + 1 : Math.max(0, this.late - 1);
    if (this.late < 24) return false;
    this.late = 0;
    this.seen = 0;
    return true;
  }
}
