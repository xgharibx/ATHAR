/**
 * Runs the open sky behind the garden: puts the hour's plain colours up at once, wakes
 * the graphics chip in short steps, lets the moving sky come over them, and rests
 * whenever nobody can see it. It passes from one light to the next in step with the
 * garden in front of it.
 *
 * At rest its pictures come at an even pace, and a frame is asked for only when one is
 * due. While the page scrolls there is one for every frame: the Moon goes with it.
 *
 * Where the phone cannot do this, `onGone` is called once and the garden draws the sky
 * itself, as it always did.
 */
import { eveningFigures, groundOf, moonPhase } from "@/components/ufuq/garden/gardenMath";
import { clamp, smooth } from "@/components/ufuq/garden/gardenNoise";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";
import { paintMoon } from "@/components/background/sky/skyPaint";
import { HorizonGl, moonSize, NoPictures, UnfitChip } from "@/components/ufuq/garden/sky/HorizonGl";
import { mixLook, plainSky, skyLook, weatherOf, type SkyLook } from "@/components/ufuq/garden/sky/skyLook";
import { sowStars } from "@/components/ufuq/garden/sky/skyStars";
import { skyFailed, skyTried, skyTrying } from "@/components/ufuq/garden/sky/skyTrial";

/** The least time between two pictures at rest, in milliseconds: 30 a second, then what a slow phone is asked for. */
const PACES = [33, 50, 66];
/** While the page scrolls: 60 a second, also where the screen shows 120. */
const QUICKEST = 12;
/** A timer wakes this long before a picture is due, and the screen's own beat does the rest. */
const EARLY = 8;
/** The page is on the move for this long after its last step. */
const ON_THE_MOVE = 160;
/** More than this and a big screen would draw more than anyone can see. */
const MOST_PIXELS = 2_600_000;
/** The Moon and the sun go up this share of what the page scrolls, and no further than out of sight. */
const RISE = 0.62;
const HIGHEST = 520;

/** Seconds of working after which an old loss of the chip is forgotten. */
const GOOD_WHILE = 30;
/** By now, in milliseconds, the garden has painted a sky of its own over the one that was given up. */
const COVERED = 12_000;

/** The day's own number, for its weather. */
const dayOf = (date: Date) => Math.floor((date.getTime() - date.getTimezoneOffset() * 60_000) / 86_400_000);

export type OpenSkyOptions = {
  light: SceneLight;
  /** Motion is wanted. Without it the chip paints one picture, and another only when something changes. */
  live: boolean;
  /** How far the page starts from the top of the sky. */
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
  private scroll = window.scrollY;
  private movedAt = -1e9;
  private drawnAt = 0;
  private raf = 0;
  private timer = 0;
  private pace = 0;
  private late = 0;
  private seen = 0;
  private light = false;
  private resting = false;
  private painted = false;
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
    this.gone = this.goal;
    this.wake();
  }

  /* ── Set up ─────────────────────────────────────────────────────── */

  private measure(w: number, h: number) {
    [this.w, this.h] = [Math.max(1, w), Math.max(1, h)];
    this.under.style.height = `${this.h}px`;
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
        const ready = gl.prepare();
        cameThrough();
        if (!ready) {
          idle(step);
          return;
        }
      } catch (why) {
        // Taken away in the middle of it, the chip has shown nothing. Too slow, it has used up one of its tries.
        if (canvas.getContext("webgl")?.isContextLost() || why instanceof NoPictures) skyTried();
        else if (why instanceof UnfitChip) skyFailed();
        gl.destroy();
        this.giveUp();
        return;
      }
      skyTried();
      this.gl = gl;
      if (gl.weak) {
        this.light = true;
        this.pace = 1;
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
    this.wake();
  }

  private reshape() {
    const { w, h, gl } = this;
    if (!gl) return;
    const dpr = Math.min(this.light ? 1.25 : 2, window.devicePixelRatio || 1, Math.sqrt(MOST_PIXELS / (w * h)));
    gl.resize(w, h, dpr, sowStars(w, groundOf(h), eveningFigures(this.options.date.getMonth()), this.light ? 9000 : undefined));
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
    this.canvas?.remove();
    this.canvas = null;
    this.gl = null;
    this.painted = false;
    this.stopClock();
  }

  /** The garden draws the sky from now on. The last picture stays under it until that is there. */
  private giveUp() {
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

  /* ── What the garden and the page tell it ───────────────────────── */

  resize(w: number, h: number) {
    this.measure(w, h);
    this.reshape();
    this.ask();
  }

  setScroll(y: number) {
    if (y === this.scroll) return;
    this.scroll = y;
    if (this.resting) return;
    this.movedAt = performance.now();
    this.ask();
  }

  /** The page is another one: how far it starts from the top of the sky. */
  setAbove(above: number) {
    if (above === this.options.above) return;
    this.options.above = above;
    this.movedAt = performance.now();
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
    if (resting) window.clearTimeout(this.timer);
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
    this.under.style.background = plainSky(light, groundOf(this.h));
    this.passing = seconds > 0 && this.painted ? { from: this.shown, at: this.t, hold, seconds } : null;
    this.look = look;
    if (!this.passing) {
      this.shown = look;
      this.gl?.freshen();
    }
    this.ask();
  }

  /* ── Each picture ───────────────────────────────────────────────── */

  private get goal() {
    return Math.min(HIGHEST, Math.max(0, this.scroll + this.options.above) * RISE);
  }

  private get moving() {
    return performance.now() - this.movedAt < ON_THE_MOVE || Math.abs(this.goal - this.gone) > 0.5;
  }

  private ask() {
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
    if (this.resting && !this.passing) return;
    this.timer = window.setTimeout(() => this.ask(), Math.max(0, this.drawnAt + PACES[this.pace]! - EARLY - performance.now()));
  }

  private frame(now: number) {
    this.raf = 0;
    if (this.dead || !this.gl) return;
    const { live } = this.options;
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
    // It follows the page softly, so another page never makes the Moon jump.
    this.gone += (this.goal - this.gone) * (this.painted && live ? 1 - Math.exp(-step * 26) : 1);
    if (Math.abs(this.goal - this.gone) < 0.5) this.gone = this.goal;
    this.pass();
    this.gl.draw({ look: this.shown, t: this.t, hour: this.hour, weather: this.weather, gone: this.gone });
    if (!this.painted) {
      this.painted = true;
      this.canvas!.classList.add("is-here");
    }
    if (this.moving || this.passing) this.ask();
    else if (live) this.beat();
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
      this.reshape();
    } else {
      this.giveUp();
      return true;
    }
    return false;
  }

  destroy() {
    this.dead = true;
    this.stopClock();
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
