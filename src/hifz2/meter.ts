/**
 * Is someone speaking this very moment? The listener's news are about a second old,
 * and a voice must never speak over the reciter. So the sound's level answers for
 * now: speech stands well above the quiet of the room, whatever that quiet is.
 */
export class Meter {
  private floor = 1;
  private peak = 0;
  private at = -1;
  /** When a voice was last heard (clock, ms). */
  voiceAt = -1;
  /** And when so much as the end of one: many let their voice sink in the last word of an ayah. */
  private sinksAt = -1;

  /** The level now, 0 to 1. */
  add(level: number, clock: number): void {
    const s = this.at < 0 ? 0 : Math.min(1, (clock - this.at) / 1000);
    this.at = clock;
    // The room's quiet is found at once and forgotten slowly; the voice's height fades within some seconds.
    this.floor = level < this.floor ? level : this.floor + (level - this.floor) * 0.05 * s;
    this.peak = level > this.peak ? level : this.peak + (level - this.peak) * 0.08 * s;
    const height = this.peak - this.floor;
    if (height <= 0.02) return;
    if (level > this.floor + 0.25 * height) this.voiceAt = clock;
    if (level > this.floor + 0.08 * height) this.sinksAt = clock;
  }

  /** How long there has been no voice (ms). */
  quietFor(clock: number): number {
    return this.voiceAt < 0 ? Infinity : clock - this.voiceAt;
  }
  /** How long there has not been so much as a sinking voice (ms): the reciter has finished. Where it is not quiet this may never come. */
  silentFor(clock: number): number {
    return this.sinksAt < 0 ? Infinity : clock - this.sinksAt;
  }
}
