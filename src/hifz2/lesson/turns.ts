/**
 * One open microphone for all of a lesson's turns. To each turn (sitting.ts) it looks like an
 * ear that is opened and closed; the phone's microphone opens once, and what was learned of
 * the voice stays from turn to turn. Between turns nothing is heard.
 */
import type { Ear, EarNews, OpenEar, Sitting, Trouble } from "../ear/ear";
import type { Habits } from "../ear/evidence";

export class Turns implements Ear {
  private readonly ear: Ear;
  private readonly habits: Habits | null;
  /** What happens to the microphone while nobody's turn is on. */
  private readonly meanwhile: { onTrouble: (what: Trouble) => void; onLevel: (level: number) => void };
  private mic: Sitting | null = null;
  private news: EarNews | null = null;
  /** What was asked of the microphone while it was still being opened. */
  private opening: Promise<void> | null = null;
  private resting = false;
  private over = false;

  constructor(ear: Ear, habits: Habits | null, meanwhile: Turns["meanwhile"]) {
    this.ear = ear;
    this.habits = habits;
    this.meanwhile = meanwhile;
  }

  prepare = (): Promise<void> => this.ear.prepare();

  /** The microphone is opened once, at the lesson's beginning, and hears nothing yet: whoever is asked for it is asked then, and not in the middle. */
  begin(ranges: Array<[number, number]>): Promise<void> {
    this.opening ??= this.take(ranges);
    return this.opening;
  }

  private async take(ranges: Array<[number, number]>): Promise<void> {
    const mic = await this.ear.open(
      { ranges, habits: this.habits },
      {
        onNews: (events, view, behind) => this.news?.onNews(events, view, behind),
        onLevel: (level) => (this.news ?? this.meanwhile).onLevel(level),
        onTrouble: (trouble) => (this.news ?? this.meanwhile).onTrouble(trouble),
      },
    );
    // Left meanwhile: nobody else would ever close it.
    if (this.over) return void (await mic.close().catch(() => undefined));
    this.mic = mic;
    mic.deafen(true);
    if (this.resting) await mic.rest(true);
  }

  open = async (what: OpenEar, news: EarNews): Promise<Sitting> => {
    const ranges = what.ranges!;
    await this.begin(ranges);
    const { mic } = this;
    if (!mic) throw new Error("the lesson is over");
    this.news = news;
    await mic.turn(ranges);
    mic.deafen(false);
    return {
      ...mic,
      close: async () => {
        const recited = await mic.settle();
        if (this.news === news) this.news = null;
        return { recited, frames: 0 };
      },
    };
  };

  /** They have said that they said it right: from now on this is how they say these sounds. */
  believe(ways: Array<[number, number]>): void {
    this.mic?.believe(ways);
  }
  /** Listen for a voice only, with nobody's turn on: is there someone? */
  attend(on: boolean): void {
    this.mic?.deafen(!on);
  }
  /** Let go of the microphone for a while, or take it back. False when it cannot be had. */
  async rest(on: boolean): Promise<boolean> {
    this.resting = on;
    if (!on) await this.opening?.catch(() => undefined);
    return this.mic ? this.mic.rest(on) : on;
  }
  /** The lesson is over. */
  async end(): Promise<void> {
    this.over = true;
    const { mic } = this;
    this.mic = null;
    this.news = null;
    await mic?.close().catch(() => undefined);
  }
}
