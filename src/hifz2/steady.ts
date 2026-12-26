/**
 * Where the page stands. The listener thinks aloud: for a moment it may take a stammer,
 * or another voice in the room, for a step to another ayah, and take it back half a
 * second later. Someone looking at the page should not see that. Going on is
 * shown at once; a step back or a leap only when it has held for a second.
 */
const HOLDS = 1000;
/** So many words further on is still going on: some were said fast, or left out. */
const GOES_ON = 6;

export class Steady {
  /** The word the page stands at, or -1. */
  word = -1;
  private readonly next: (word: number) => number;
  private step: { word: number; since: number } | null = null;

  constructor(next: (word: number) => number) {
    this.next = next;
  }

  /** Is a step to somewhere else being waited for? */
  get waiting(): boolean {
    return this.step !== null;
  }

  private goesOn(from: number, to: number): boolean {
    let w = from;
    for (let i = 0; i <= GOES_ON; i++) {
      if (w === to) return true;
      if ((w = this.next(w)) < 0) return false;
    }
    return false;
  }

  /** The word the listener takes for the last one said. `certain`: it has told that this is the place. */
  at(word: number, clock: number, certain: boolean): number {
    if (word < 0) return this.word;
    if (certain || this.word < 0 || this.goesOn(this.word, word) || this.goesOn(word, this.word) && this.word - word <= 2) {
      this.step = null;
      this.word = word;
    } else if (!this.step || !this.goesOn(this.step.word, word)) this.step = { word, since: clock };
    else if (clock - this.step.since >= HOLDS) {
      this.step = null;
      this.word = word;
    } else this.step.word = word;
    return this.word;
  }

  /** Nothing is known any more. */
  forget(): void {
    this.word = -1;
    this.step = null;
  }
}
