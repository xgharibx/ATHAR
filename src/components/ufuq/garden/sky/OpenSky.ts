/**
 * Runs the open sky behind the garden: puts the hour's plain colours up at once, wakes
 * the graphics chip in short steps, lets the moving sky come over them, and rests
 * whenever nobody can see it. It passes from one light to the next in step with the
 * garden in front of it.
 *
 * The garden itself stands before it in the same picture, on the same chip
 * (chip/ChipGarden.ts), so the browser has one picture to put behind the page, not three.
 *
 * Its pictures come at an even pace, also while the page scrolls, and a frame is asked for
 * only when one is due. Nothing in it follows the page: a page moves on a thread of its
 * own, and what is drawn after it always comes a little late, so a Moon that went along
 * with it shook. The Moon, which no word can be read over, goes out softly as soon as the
 * page leaves its top.
 *
 * Where the phone cannot do this, `onGone` is called once and the garden is drawn by the
 * browser, sky and all (GardenEngine.ts).
 */
import { eveningFigures, groundOf, moonPhase } from "@/components/ufuq/garden/gardenMath";
import { clamp, smooth } from "@/components/ufuq/garden/gardenNoise";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";
import { paintMoon } from "@/components/background/sky/skyPaint";
import { Photo } from "@/components/ufuq/garden/chip/Photo";
import { HorizonGl, moonSize, NoPictures, UnfitChip } from "@/components/ufuq/garden/sky/HorizonGl";
import { mixLook, plainSky, sameLook, skyLook, weatherOf, type SkyLook } from "@/components/ufuq/garden/sky/skyLook";
import { sowStars } from "@/components/ufuq/garden/sky/skyStars";
import { skyFailed, skyTried, skyTrying } from "@/components/ufuq/garden/sky/skyTrial";

/** The least time between two pictures at rest, in milliseconds: 30 a second, then what a slow phone is asked for. */
const PACES = [33, 50, 66];
/** While the Moon goes up to another page's place: 60 a second, also where the screen shows 120. */
const QUICKEST = 12;
/** A timer wakes this long before a picture is due, and the screen's own beat does the rest. */
const EARLY = 8;
/** More than this and a big screen would draw more than anyone can see. */
const MOST_PIXELS = 2_600_000;
/** The Moon goes out, or comes back, by this much of what is left in a second. */
const FADE = 7;
/** Under everything until the moving sky has come over it. */
const COME_IN = 1000;

/** Seconds of quiet after a change before a photograph of it is taken. */
const PHOTO_AFTER = 1.6;
/** Seconds that a photograph waits at the most for the garden to be whole again. */
const PATIENCE = 8;
/** Seconds of working after which an old loss of the chip is forgotten. */
const GOOD_WHILE = 30;
/** By now, in milliseconds, the garden has painted a sky of its own over the one that was given up. */
const COVERED = 12_000;

/** The day's own number, for its weather. */
const dayOf = (date: Date) => Math.floor((date.getTime() - date.getTimezoneOffset() * 60_000) / 86_400_000);

/** What stands before the sky in the same picture. It has the chip for as long as the sky has it. */
export interface Front {
  /** It is on its way to another light: that is seen through, also where nothing else moves. */
  readonly busy: boolean;
  /** One short step of getting ready; true once there is nothing left to do. Throws where this chip cannot do it. */
  prepare(): boolean;
  resize(w: number, h: number, dpr: number): void;
  draw(dt: number): void;
  /** Out of sight, or seen again. */
  rest(on: boolean): void;
  /** The chip is a slow one. */
  spare(): void;
  destroy(): void;
}

export type OpenSkyOptions = {
  /** Makes what stands before the sky, each time the chip is had. */
  front?: (chip: WebGLRenderingContext) => Front;
  light: SceneLight;
  /** Motion is wanted. Without it the chip paints one picture, and another only when something changes. */
  live: boolean;
  /** How far above the screen the Moon and the sun stand on this page. */
  above: number;
  date: Date;
  /** This phone cannot draw it, or can no longer. */
  onGone: () => void;
};

type Passing = { from: SkyLook; at: number; hold: number; seconds: number };

export class OpenSky {
  private readonly under = document.createElement("div");
  private canvas: HTMLCanvasElement | null = null;
  private gl: HorizonGl | null = null;
  private look: SkyLook;
  private shown: SkyLook;
  private passing: Passing | null = null;
  private w = 1;
  private h = 1;
  private t = 0;
  private gone = 0;
  /** The page has left its top, and how much of the Moon still shows. */
  private away = false;
  private moon = 1;
  private front: Front | null = null;
  /** Takes photographs of it all, for behind the page while the chip is away; and when the next is due, on this sky's clock. */
  private photo: Photo | null = null;
  private photoAt = PHOTO_AFTER;
  private drawnAt = 0;
  private raf = 0;
  private timer = 0;
  private pace = 0;
  private late = 0;
  private seen = 0;
  private light = false;
  private resting = false;
  private painted = false;
  /** Its picture has come up, over the plain colours or the photograph. */
  private here = false;
  private dead = false;
  private retries = 0;
  /** The chip was taken away, and will be asked again. */
  private asleep = false;
  private wokeAt = 0;
  private readonly hour: number;
  private readonly weather: number;

  constructor(private readonly host: HTMLElement, private readonly options: OpenSkyOptions, w: number, h: number) {
    this.look = this.shown = skyLook(options.light);
    // Another part of its weather each time. Not a share of a day, or every evening would have the clouds of the last.
    this.hour = (options.date.getTime() / 1000) % 7919;
    this.weather = weatherOf(dayOf(options.date));
    this.under.className = "u-garden-sky";
    this.under.setAttribute("aria-hidden", "true");
    host.prepend(this.under);
    this.measure(w, h);
    this.gone = options.above;
    this.wake();
  }

  /* ── Set up ─────────────────────────────────────────────────────── */

  private measure(w: number, h: number) {
    [this.w, this.h] = [Math.max(1, w), Math.max(1, h)];
    this.under.style.height = `${this.h}px`;
    this.dropPhoto();
  }

  /**
   * Phones take the chip away from an app that is out of sight. A photograph of the garden stands in its place until it
   * is had again, or the person would come back to an empty sky. What the chip has drawn can be photographed only right
   * after, before the browser has it; and comes over the pictures that follow.
   *
   * Every page lays a shade of its own over the garden, and flowers are added to it: whatever has changed is photographed
   * again once it has settled, and the last photograph stays until then.
   */
  private photograph() {
    if (this.front?.busy || this.passing || this.moving) this.photoAt = this.t + PHOTO_AFTER;
    if (this.t <= this.photoAt) return;
    this.photoAt = Infinity;
    this.photo?.take(Math.round(this.w), Math.round(this.h));
  }

  /** To be asked before a picture is drawn: while the chip has nothing to do, it does not have to be waited for. */
  private develop() {
    const image = this.photo?.develop();
    if (image) this.under.replaceChildren(image);
  }

  /** The hour's plain colours alone: the photograph is of another light, or another size. */
  private dropPhoto() {
    this.photo?.drop();
    this.under.replaceChildren();
    this.under.style.background = plainSky(this.options.light, groundOf(this.h));
  }

  private wake() {
    const canvas = document.createElement("canvas");
    canvas.className = "u-garden u-garden-open";
    canvas.setAttribute("aria-hidden", "true");
    const gl = HorizonGl.on(canvas, this.w);
    if (!gl) {
      this.giveUp();
      return;
    }
    this.canvas = canvas;
    canvas.addEventListener("webglcontextlost", () => {
      if (this.dead || this.canvas !== canvas) return;
      // The plain colours are back at once, and it tries again, a few times. Phones do this to an app that is out of
      // sight, so after a good while of working it starts counting afresh.
      if (this.t - this.wokeAt > GOOD_WHILE) this.retries = 0;
      this.letGo();
      if (this.retries++ >= 3) this.giveUp();
      else {
        this.asleep = true;
        window.setTimeout(() => this.wakeAgain(), 3000);
      }
    });
    const step = () => {
      if (this.dead || this.canvas !== canvas) return;
      if (gl.waiting) {
        window.setTimeout(step, 40);
        return;
      }
      try {
        const cameThrough = skyTrying();
        let ready = gl.prepare();
        if (ready && this.options.front) {
          if (!this.front) {
            (this.front = this.options.front(gl.chip)).rest(this.resting);
            this.photo = new Photo(gl.chip);
          }
          ready = this.front.prepare();
        }
        cameThrough();
        if (!ready) {
          idle(step);
          return;
        }
      } catch (why) {
        // Taken away in the middle of it, the chip has shown nothing. Too slow, it has used up one of its tries.
        if (canvas.getContext("webgl")?.isContextLost() || why instanceof NoPictures) skyTried();
        else if (why instanceof UnfitChip) skyFailed();
        this.dropFront();
        gl.destroy();
        this.giveUp();
        return;
      }
      skyTried();
      this.gl = gl;
      gl.tall = Boolean(this.front);
      if (gl.weak) {
        this.light = true;
        this.pace = 1;
        this.front?.spare();
      }
      this.reshape();
      this.under.after(canvas);
      this.bringMoon();
      this.ask();
    };
    idle(step);
  }

  /** Not while nobody can see it: the chip would only be taken away again. */
  private wakeAgain() {
    if (this.dead || !this.asleep || document.hidden) return;
    this.asleep = false;
    this.wokeAt = this.t;
    this.photoAt = this.t + PHOTO_AFTER;
    this.wake();
  }

  private reshape() {
    const { w, h, gl } = this;
    if (!gl) return;
    const dpr = Math.min(this.light ? 1.25 : 2, window.devicePixelRatio || 1, Math.sqrt(MOST_PIXELS / (w * h)));
    gl.resize(w, h, dpr, sowStars(w, groundOf(h), eveningFigures(this.options.date.getMonth()), this.light ? 9000 : undefined));
    this.front?.resize(w, h, dpr);
  }

  /** The Moon in tonight's real phase, painted a little at a time. */
  private bringMoon() {
    const work = paintMoon(moonSize(this.w) * Math.min(2, window.devicePixelRatio || 1), moonPhase(this.options.date));
    const step = () => {
      if (this.dead) return;
      const until = performance.now() + 5;
      while (performance.now() < until) {
        const next = work.next();
        if (!next.done) continue;
        if (next.value) this.gl?.setMoon(next.value);
        this.ask();
        return;
      }
      idle(step);
    };
    idle(step);
  }

  /** The chip was taken away: the plain colours are back. */
  private letGo() {
    this.dropFront();
    this.under.style.visibility = "";
    this.canvas?.remove();
    this.canvas = null;
    this.gl = null;
    this.painted = this.here = false;
    this.stopClock();
  }

  /** The garden draws the sky from now on. The last picture stays under it until that is there. */
  private giveUp() {
    if (this.dead) return;
    this.dropFront();
    this.under.style.visibility = "";
    const { canvas, gl } = this;
    this.canvas = null;
    this.gl = null;
    this.stopClock();
    this.options.onGone();
    this.leftover = () => {
      gl?.destroy();
      canvas?.remove();
    };
    window.setTimeout(this.leftover, COVERED);
  }
  private leftover: (() => void) | null = null;

  private dropFront() {
    this.front?.destroy();
    this.front = this.photo = null;
  }

  /** What stands before the sky cannot be had: all of it is drawn by the browser instead. */
  unfit() {
    window.setTimeout(() => { if (this.gl) this.giveUp(); }, 0);
  }

  /* ── What the garden and the page tell it ───────────────────────── */

  resize(w: number, h: number) {
    this.measure(w, h);
    this.photoAt = this.t + PHOTO_AFTER;
    this.reshape();
    this.ask();
  }

  /** The page has left its top, or is back there. */
  setAway(away: boolean) {
    if (away === this.away) return;
    this.away = away;
    this.ask();
  }

  /** The page is another one, with the Moon and the sun in another place. */
  setAbove(above: number) {
    if (above === this.options.above) return;
    this.options.above = above;
    this.ask();
  }

  setLive(live: boolean) {
    this.options.live = live;
    this.ask();
  }

  /** Behind another garden, or in a hidden app, it rests: it stands still, and shows only what changes it. */
  setResting(resting: boolean) {
    if (resting === this.resting) return;
    this.resting = resting;
    this.front?.rest(resting);
    if (resting) {
      window.clearTimeout(this.timer);
      // What is still on its way is seen through.
      if (this.front?.busy) this.ask();
    }
    else {
      this.wakeAgain();
      this.ask();
    }
  }

  /** Pass to another light over `seconds`, after holding still for `hold` of them. */
  turn(light: SceneLight, seconds: number, hold = 0) {
    const now = new Date();
    if (dayOf(now) !== dayOf(this.options.date)) {
      // The app has been open since yesterday: tonight has a Moon of its own.
      this.options.date = now;
      this.bringMoon();
    }
    this.options.light = light;
    const look = skyLook(light);
    // A garden that is made again says what the light is, also where it has not changed: its photograph is still true.
    if (!sameLook(this.look, look)) {
      this.dropPhoto();
      this.photoAt = this.t + PHOTO_AFTER;
    }
    this.passing = seconds > 0 && this.painted ? { from: this.shown, at: this.t, hold, seconds } : null;
    this.look = look;
    if (!this.passing) {
      this.shown = look;
      this.gl?.freshen();
    }
    this.ask();
  }

  /* ── Each picture ───────────────────────────────────────────────── */

  /** On its way to where another page has the Moon. */
  private get moving() {
    return Math.abs(this.options.above - this.gone) > 0.5;
  }

  /** Another picture is wanted, now or as soon as one is due. */
  ask() {
    if (this.raf || this.dead || !this.gl) return;
    this.raf = requestAnimationFrame((now) => this.frame(now));
  }

  private stopClock() {
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.timer);
    this.raf = this.timer = 0;
  }

  /** The next picture, an even step after the last one; or none, unless something asks. */
  private beat() {
    window.clearTimeout(this.timer);
    if (this.resting && !this.passing && !this.front?.busy) return;
    this.timer = window.setTimeout(() => this.ask(), Math.max(0, this.drawnAt + PACES[this.pace]! - EARLY - performance.now()));
  }

  private frame(now: number) {
    this.raf = 0;
    if (this.dead || !this.gl) return;
    const { live, above } = this.options;
    const quick = this.moving || (!live && this.passing !== null);
    const since = now - this.drawnAt;
    if (this.painted && since < (quick ? QUICKEST : PACES[this.pace]! - EARLY)) {
      // At rest no timer runs, and what was asked for must still be shown.
      if (quick || this.resting) this.ask();
      else this.beat();
      return;
    }
    this.drawnAt = now;
    const step = clamp(since / 1000, 0, 0.25);
    if (live && this.painted) {
      this.t += step;
      if (!quick && this.tooSlow(since)) return;
    } else if (this.passing) this.t += step;
    // Softly, so another page never makes the Moon jump.
    const soft = (speed: number) => (this.painted && live ? 1 - Math.exp(-step * speed) : 1);
    this.gone += (above - this.gone) * soft(26);
    if (!this.moving) this.gone = above;
    const wanted = this.away ? 0 : 1;
    this.moon += (wanted - this.moon) * soft(FADE);
    if (Math.abs(wanted - this.moon) < 0.01) this.moon = wanted;
    this.pass();
    this.develop();
    this.gl.draw({ look: this.shown, t: this.t, hour: this.hour, weather: this.weather, gone: this.gone, moon: this.moon });
    this.front?.draw(live && this.painted ? step : 0);
    this.photograph();
    this.painted = true;
    // Over a photograph of the garden it comes only with the garden in it, or an empty sky would show between the two.
    if (!this.here && !(this.under.firstChild && this.front?.busy && this.t - this.wokeAt < PATIENCE)) this.comeUp();
    if (this.moving || this.passing) this.ask();
    else if (live || this.front?.busy) this.beat();
  }

  private comeUp() {
    this.here = true;
    const { canvas } = this;
    canvas!.classList.add("is-here");
    // One layer less for the chip to put together, for as long as the moving sky covers it.
    window.setTimeout(() => { if (this.canvas === canvas) this.under.style.visibility = "hidden"; }, COME_IN);
  }

  /** The look between two lights, as far as it has come. */
  private pass() {
    const p = this.passing;
    if (!p) return;
    const left = 1 - (this.t - p.at - p.hold) / p.seconds;
    // The same curve as the garden's old picture fades by.
    this.shown = mixLook(p.from, this.look, 1 - smooth(0, 1, left));
    if (left > 0) return;
    this.shown = this.look;
    this.passing = null;
  }

  /** A phone that cannot keep up gets fewer pictures, then a lighter sky, and then only the garden's own. */
  private tooSlow(since: number): boolean {
    this.seen += 1;
    if (this.seen < 20 || since > 1500) return false;
    this.late = since > PACES[this.pace]! * 2.2 ? this.late + 1 : Math.max(0, this.late - 1);
    if (this.late < 24) return false;
    this.late = this.seen = 0;
    if (this.pace < PACES.length - 1) this.pace += 1;
    else if (!this.light) {
      this.light = true;
      this.front?.spare();
      this.reshape();
    } else if (!this.front) {
      this.giveUp();
      return true;
    }
    return false;
  }

  destroy() {
    this.dead = true;
    this.stopClock();
    this.dropFront();
    this.gl?.destroy();
    this.canvas?.remove();
    this.leftover?.();
    this.under.remove();
  }
}

/** In a quiet moment, or very soon: a page with something always moving on it may never be quiet. */
function idle(fn: () => void) {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout: 120 });
  else window.setTimeout(fn, 60);
}
