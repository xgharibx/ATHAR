/**
 * Runs the classic design's sky: paints the still one at once, starts the moving
 * one when asked, keeps both clear of the words, and rests whenever nobody can
 * see it.
 *
 * At rest its pictures come at an even step, and a frame is asked for only when one
 * is due. While a finger moves the page, or something quick crosses the sky, there is
 * one for every frame of the screen: a sky that follows the page in steps looks broken.
 */
import { isTouchScreen } from "@/lib/touchScreen";
import { moonIllumination, moonPhase } from "@/components/ufuq/garden/gardenMath";
import { openCount } from "@/lib/backStack";
import { QuietPlaces, type SkyWindow } from "./quietPlaces";
import { CROSSING, FLIGHT_SECONDS, flightAt, MOST_FLIGHTS, MOST_STARS, onRing, seatInSky, seatRound, starsFor, theRing, type Flight, type Seat } from "./dayStars";
import { FLYING, GOLD, MINE, moonRoom, openness, skyShape, smooth, starMap, type SkyPalette, type StarMapOptions } from "./skyMath";
import { SkyGl } from "./skyGl";
import { paintMoon } from "./skyPaint";
import { METEOR_REACH, METEOR_SECONDS, type SkyScene } from "./skyScene";
import { SkyStill } from "./skyStill";
import { findOnGlass } from "@/lib/onGlass";

/**
 * Pictures a second at rest. Between two of them the gold dust, the quickest thing in the sky, drifts less than the
 * eye can tell. At 12 it hopped two or three pixels at a time, and the whole sky looked as if it lagged.
 */
export const FRAMES = 30;
/** On a computer, where a picture costs next to nothing. */
const DESK_FRAMES = 60;
/** A modest phone, and the least before the sky itself is made lighter. */
const MODEST_FRAMES = 20;
const FEWEST_FRAMES = 15;
/** The least time between two pictures, in milliseconds, whatever is moving: 60 a second, also where the screen shows 120. */
const QUICKEST = 12;
/** The same for a phone that cannot give so many while the page scrolls. */
const STRAINED = 28;
/** A page is on the move for this long after its last step, in milliseconds. */
const ON_THE_MOVE = 160;
/** A timer wakes this long before a picture is due, and the screen's own beat does the rest. */
const EARLY = 8;
/** How often a resting sky looks whether it may go on. */
const LOOK_AGAIN = 100;
/** The stars come after the words in about this many seconds: quicker than anyone reads, slower than a jump. */
const FOLLOW_SECONDS = 0.16;
const MOON_R = 32;
/** The Moon's middle, this far under the top bar. */
const MOON_DROP = 72;
/** Scrolled this far, the page has words where the Moon stands. */
const MOON_AWAY = 24;
/** More than this and a big screen would draw more than anyone can see. */
const MOST_PIXELS = 2_600_000;
/** A phone with few cores or little memory starts with a lighter sky, before it has to struggle with a full one. */
const isModest = () => {
  const { hardwareConcurrency = 8, deviceMemory = 8, userAgent } = navigator as Navigator & { deviceMemory?: number };
  // Safari, and so every browser and app on an iPhone, says 4 cores for any phone: it is a way of not telling. Those are
  // judged by the time their first small picture takes (skyGl.ts), or every iPhone would pass for a weak one.
  const told = !/AppleWebKit/.test(userAgent) || /Chrome\//.test(userAgent);
  return (told && hardwareConcurrency <= 4) || deviceMemory <= 3;
};
const atDesk = () => !isTouchScreen() && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches === true;

export type SkyOptions = {
  palette: SkyPalette;
  /** A whole sky, or only stars over a page that has colours of its own. */
  whole: boolean;
  /** The page has settled: the graphics chip may start. */
  ready: boolean;
  /** Motion is wanted. Without it the chip paints one picture, and another only when the page scrolls. */
  moving: boolean;
  meteors: boolean;
  /** After Maghrib a light theme shows a pale Moon, never a sun. */
  dark: boolean;
  /** Today's tasbeeh. */
  dayTotal: number;
  date: Date;
  figures?: StarMapOptions["figures"];
  /** What stands in front of the sky. */
  roots: () => Array<Element | null | undefined>;
  /** The moving sky has painted (true), or is gone and the still one is back (false). */
  onMoving?: (painted: boolean) => void;
};

export class SkyEngine {
  private readonly still = document.createElement("canvas");
  private readonly painter = new SkyStill(this.still);
  private live: HTMLCanvasElement | null = null;
  private gl: SkyGl | null = null;
  private readonly places = new QuietPlaces();
  private readonly scene: SkyScene;
  private view: SkyWindow = { left: 0, top: 0, w: 0, h: 0 };
  private barBottom = 0;
  private painted = false;
  private raf = 0;
  private timer = 0;
  private look = 0;
  private drawnAt = 0;
  private late = 0;
  private seen = 0;
  /** Pictures a second at rest: at best, and now. */
  private pace = FRAMES;
  private frames = FRAMES;
  private least = QUICKEST;
  private movedAt = -1e9;
  private wasQuick = false;
  private strain = 0;
  private dpr = 1;
  private shown = true;
  private dead = false;
  private nextMeteor = 6;
  private touchedAt = -9;
  private painting = 0;
  private retries = 0;
  private slowed = false;
  private modest = isModest();
  /** The phone has no WebGL: the still sky is all there is, so all of it is painted. */
  private unable = false;
  /** Its programs would not run here, so they are not tried again. */
  private gaveUp = false;
  private total = 0;
  /** When each of your stars appeared, in the sky's seconds. */
  private born: number[] = [];
  private flights: Flight[] = [];
  /** Where the string's middle is on the page, and how far your stars have gathered round it, 0 to 1. */
  private middle: { x: number; y: number } | null = null;
  private gathered = 0;
  private newBorn = true;
  private stoodAt = NaN;
  private seats: Array<{ sky: Seat; ring: Seat }> = [];
  private readonly off: Array<() => void> = [];

  constructor(private readonly host: HTMLElement, private options: SkyOptions) {
    const { w, h } = this.measureHost();
    this.scene = {
      shape: skyShape(w, h), map: new Float32Array(0), near: new Float32Array(0), palette: options.palette, t: 0, scroll: window.scrollY,
      hour: hourOf(options.date), boxes: [], orb: null, moon: null, meteor: null,
    };
    this.still.setAttribute("aria-hidden", "true");
    host.append(this.still);
    this.pace = this.frames = this.modest ? MODEST_FRAMES : atDesk() ? DESK_FRAMES : FRAMES;
    if (this.modest) this.least = STRAINED;
    this.reshape();
    this.listen();
    this.total = options.dayTotal;
    this.born = new Array<number>(starsFor(this.total)).fill(-9);
    this.off.push(onRing(() => this.lookAgain(30)));
    this.readPlaces();
    this.gathered = this.middle ? 1 : 0;
    this.paintPictures();
    this.placeOrb(1);
    this.placeMine(0);
    this.ask();
    if (options.ready) this.startLive();
  }

  /* ── Set up ─────────────────────────────────────────────────────── */

  private measureHost() {
    const r = this.host.getBoundingClientRect();
    this.view = { left: r.left, top: r.top, w: Math.max(1, this.host.clientWidth), h: Math.max(1, this.host.clientHeight) };
    return this.view;
  }

  private listen() {
    const on = (target: EventTarget, type: string, fn: (e: Event) => void, capture = false) => {
      target.addEventListener(type, fn, { passive: true, capture });
      this.off.push(() => target.removeEventListener(type, fn, { capture }));
    };
    on(document, "scroll", (e) => this.onScroll(e), true);
    on(document, "visibilitychange", () => this.ask());
    on(window, "pointerdown", () => { this.touchedAt = this.scene.t; });
    void document.fonts?.ready.then(() => this.lookAgain());
    // A number that ticks keeps its length: nothing to look for. New words, or a new part of the page, are looked for at
    // once, and again while they slide into place.
    const matters = (m: MutationRecord) => {
      if (m.type === "characterData") return Math.abs((m.target.nodeValue ?? "").length - (m.oldValue ?? "").length) > 1;
      return [...m.addedNodes, ...m.removedNodes].some((n) => n.nodeType === Node.ELEMENT_NODE || (n.nodeValue ?? "").length > 6);
    };
    const pageChanged = new MutationObserver((list) => {
      if (list.some(matters)) this.follow();
    });
    pageChanged.observe(document.getElementById("root") ?? document.body, { childList: true, subtree: true, characterData: true, characterDataOldValue: true });
    this.off.push(() => pageChanged.disconnect());
    if (typeof ResizeObserver === "function") {
      const sized = new ResizeObserver(() => this.onResize());
      sized.observe(this.host);
      const main = findOnGlass("main");
      // The page grew or shrank, so what is below has moved: no star may stand in it even for a moment.
      const grew = new ResizeObserver(() => this.lookNow());
      if (main) grew.observe(main);
      this.off.push(() => sized.disconnect(), () => grew.disconnect());
    }
    if (typeof IntersectionObserver === "function") {
      // A page with a background of its own hides this one.
      const seen = new IntersectionObserver((list) => {
        this.shown = list[list.length - 1]!.isIntersecting;
        if (this.shown) this.lookAgain();
      });
      seen.observe(this.host);
      this.off.push(() => seen.disconnect());
    }
  }

  private reshape() {
    const { w, h } = this.view;
    const { palette, whole, figures } = this.options;
    this.dpr = Math.min(this.slowed ? 1 : this.modest ? 1.5 : 2, window.devicePixelRatio || 1, Math.sqrt(MOST_PIXELS / (w * h)));
    this.scene.shape = skyShape(w, h);
    this.newBorn = true;
    this.seats = Array.from({ length: MOST_STARS }, (_, i) => ({ sky: seatInSky(i, w, h), ring: seatRound(i, w) }));
    const starless = palette.kind === "day" || palette.kind === "paper";
    this.scene.map = starless ? new Float32Array(0) : starMap(this.scene.shape, { figures: whole ? figures : undefined, thin: this.slowed || this.modest || !whole });
    for (const c of [this.still, this.live]) if (c) c.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;transition:opacity 350ms ease-out;opacity:${c === this.live ? (this.painted ? 1 : 0) : this.painted ? "0;display:none" : 1}`;
    this.gl?.resize(w, h, this.dpr, this.slowed || this.modest);
  }

  private onResize() {
    const { w, h } = this.view;
    const nw = this.host.clientWidth;
    const nh = this.host.clientHeight;
    if (!nw || !nh || (nw === w && nh === h)) return;
    // The on-screen keyboard shrinks the window; the sky stays put.
    if (nw === w && nh < h && nh > h * 0.55) return;
    this.measureHost();
    this.reshape();
    this.lookAgain();
  }

  /** The Moon, painted a little at a time once the page has settled. */
  private paintPictures() {
    const { palette, whole, date, dark } = this.options;
    const mine = ++this.painting;
    const { scene } = this;
    const day = palette.kind === "day";
    scene.moon = null;
    scene.orb = whole && palette.kind !== "paper"
      ? { x: 0, y: 0, r: MOON_R, show: 0, sun: day && !dark, lit: day && !dark ? 1 : moonIllumination(moonPhase(date)) }
      : null;
    if (!whole || palette.kind === "paper") return;
    if (scene.orb!.sun) return;
    const work = paintMoon(MOON_R * Math.min(2, window.devicePixelRatio || 1), moonPhase(date));
    const step = () => {
      if (this.dead || mine !== this.painting) return;
      const until = performance.now() + 5;
      while (performance.now() < until) {
        const next = work.next();
        if (!next.done) continue;
        if (next.value) scene.moon = { canvas: next.value, born: scene.t };
        this.ask();
        return;
      }
      idle(step);
    };
    idle(step);
  }

  /* ── The moving sky ─────────────────────────────────────────────── */

  /** `ready`: the page has settled. `moving`: the sky may move; without it, it stands still but is just as rich. */
  setMoving(ready: boolean, moving: boolean) {
    const was = this.options.moving;
    this.options.ready = ready;
    this.options.moving = moving;
    if (!ready) this.stopLive();
    else if (!this.live) this.startLive();
    else if (was !== moving) {
      this.beat();
      this.ask();
    }
  }

  /** The next picture, an even step after the last one; or none, unless something asks. */
  private beat() {
    window.clearTimeout(this.timer);
    this.timer = 0;
    if (this.dead || !this.live || !this.options.moving) return;
    const wait = this.resting() ? LOOK_AGAIN : Math.max(0, this.drawnAt + 1000 / this.frames - EARLY - performance.now());
    this.timer = window.setTimeout(() => {
      if (this.resting()) this.beat();
      else this.ask();
    }, wait);
  }

  private startLive() {
    if (this.live || this.options.palette.kind === "paper" || this.gaveUp) return;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const gl = SkyGl.on(canvas, this.scene.shape, this.options.whole && this.options.palette.kind !== "day");
    this.unable = !gl;
    if (!gl) {
      this.ask();
      return;
    }
    this.live = canvas;
    canvas.addEventListener("webglcontextlost", () => {
      if (this.dead || this.live !== canvas) return;
      // The still sky is back at once, and the moving one tries again, a few times.
      this.stopLive(true);
      if (this.retries++ < 3) window.setTimeout(() => { if (!this.dead && this.options.ready) this.startLive(); }, 3000);
    });
    // Its programs are looked over one at a time, so nothing on the page waits for them.
    const step = () => {
      if (this.dead || this.live !== canvas) return;
      try {
        if (!gl.prepare()) {
          if (gl.waiting) window.setTimeout(step, 40);
          else idle(step);
          return;
        }
      } catch {
        this.live = null;
        this.unable = this.gaveUp = true;
        gl.destroy();
        this.ask();
        return;
      }
      this.gl = gl;
      if (gl.weak && !this.modest) {
        this.modest = true;
        this.pace = this.frames = MODEST_FRAMES;
        this.least = STRAINED;
      }
      this.reshape();
      this.host.append(canvas);
      this.beat();
      this.ask();
    };
    idle(step);
  }

  private stopLive(lost = false) {
    window.clearTimeout(this.timer);
    this.timer = 0;
    const { live, gl } = this;
    this.live = null;
    this.gl = null;
    // Until the chip is back, if it ever is, the still sky is painted whole.
    this.unable = lost;
    if (!lost) gl?.destroy();
    this.scene.meteor = null;
    if (this.painted) this.options.onMoving?.(false);
    this.painted = false;
    this.still.style.display = "";
    this.still.style.opacity = "1";
    live?.remove();
    this.ask();
  }

  /* ── What the page does ─────────────────────────────────────────── */

  setOptions(next: Pick<SkyOptions, "palette" | "meteors" | "dark">) {
    const before = this.options;
    this.options = { ...before, ...next };
    this.scene.palette = next.palette;
    if (before.palette !== next.palette) this.lookAgain();
    const kindOf = (o: Pick<SkyOptions, "palette" | "dark">) => `${o.palette.kind === "day" ? "day" : o.palette.kind === "paper" ? "paper" : "night"} ${o.palette.kind === "day" && o.dark} ${o.palette.milky > 0} ${o.palette.clouds > 0}`;
    if (kindOf(before) !== kindOf(this.options)) {
      this.reshape();
      this.paintPictures();
      this.gl?.forget();
      this.placeOrb(1);
      // A day has no Milky Way, so its picture was never read.
      if (next.palette.kind === "paper" || (before.palette.kind === "day") !== (next.palette.kind === "day")) this.stopLive();
      if (this.options.ready) this.startLive();
    }
    this.ask();
  }

  private onScroll(e: Event) {
    const { target } = e;
    this.scrolled = true;
    if (target instanceof Element) {
      // A list inside the page: from now on its words are carried along with it.
      if (!target.contains(this.host) && (this.places.noteList(target) || target.scrollWidth > target.clientWidth + 1)) this.lookAgain(90);
    } else {
      this.scrollY = window.scrollY;
      if (Math.abs(this.scrollY - this.readAt) > this.view.h * (this.readNear ? 0.04 : 0.4)) this.lookAgain(0);
    }
    // In this very frame, and in each one until the page has come to rest.
    this.movedAt = performance.now();
    this.ask();
  }

  private lookedAt = -1e9;
  /** At once, but never twice in one breath: a card that opens slowly grows a little every frame. */
  private lookNow() {
    if (this.dead || !this.shown || document.hidden) return;
    const now = performance.now();
    if (now - this.lookedAt < 48) {
      this.lookAgain(48);
      return;
    }
    this.lookedAt = now;
    // The rest of the page once this has come to rest.
    const moved = this.readPlaces(true);
    this.lookAgain(280);
    if (moved) this.ask();
  }

  private following: number[] = [];
  /** Something new came: its words are found as it appears, as it moves, and where it stops. */
  private follow() {
    this.lookNow();
    for (const id of this.following) window.clearTimeout(id);
    this.following = [90, 220, 420, 660].map((after) => window.setTimeout(() => this.lookNow(), after));
  }

  /** Look for the words again, once the page has settled for a moment. */
  private lookAgain(after = 90) {
    if (this.look || this.dead) return;
    this.look = window.setTimeout(() => {
      this.look = 0;
      if (this.dead || !this.shown || document.hidden) return;
      // Most changes on a page move no word that stands on the sky.
      if (this.readPlaces()) this.ask();
    }, after);
  }

  private readAt = 0;
  private readNear = false;
  /** Kept from the page's own scroll events: asking the page in the middle of a frame makes it lay itself out at once. */
  private scrollY = window.scrollY;
  /** Something scrolled since the places were last worked out. */
  private scrolled = false;
  private readPlaces(near = false): boolean {
    this.readAt = this.scrollY = window.scrollY;
    this.readNear = near;
    const roots = this.options.roots();
    this.places.read(roots, this.view, near);
    const ring = this.options.whole ? theRing()?.getBoundingClientRect() : undefined;
    const had = Boolean(this.middle);
    this.middle = ring?.width ? { x: ring.left - this.view.left + ring.width / 2, y: ring.top - this.view.top + ring.height / 2 + window.scrollY } : null;
    if (had !== Boolean(this.middle)) this.ask();
    const bar = roots.find((r) => r?.matches("[data-app-topbar]"));
    if (bar) this.barBottom = (bar as HTMLElement).offsetHeight;
    return this.moveBoxes();
  }

  /** True when any of them moved. */
  private moveBoxes(): boolean {
    const { scene } = this;
    this.scrolled = false;
    const boxes = this.places.boxes(this.view);
    // The same list as before when nothing moved: the painter then keeps what it has.
    const same = boxes.length === scene.boxes.length && boxes.every((b, i) => {
      const a = scene.boxes[i]!;
      return a.x === b.x && a.y === b.y && a.hw === b.hw && a.hh === b.hh;
    });
    if (!same) scene.boxes = boxes;
    return !same;
  }

  /* ── Each frame ─────────────────────────────────────────────────── */

  private resting() {
    // Under an open sheet nobody looks at the page's sky. The stars of a sheet are its own.
    return this.dead || !this.shown || document.hidden || (this.options.whole && this.drawnAt > 0 && openCount() > 0);
  }

  private ask() {
    if (this.raf || this.resting()) return;
    this.raf = requestAnimationFrame((now) => this.frame(now));
  }

  private placeOrb(blend: number) {
    const { orb, boxes, scroll } = this.scene;
    if (!orb) return;
    orb.x = Math.max(orb.r + 24, this.view.w * 0.2);
    // It stands where it stands. What follows the page is always drawn a little after it, and a Moon that did so shook.
    orb.y = this.barBottom + MOON_DROP;
    // Once the page leaves its top, words fly past the Moon: it goes out then, and does not blink between them.
    // All of it or none: half a Moon behind a word is only a stain.
    const room = scroll > MOON_AWAY ? 0 : smooth(0.3, 0.85, moonRoom(boxes, orb.x, orb.y, orb.r));
    // It goes at once, and comes back slowly.
    orb.show += (room - orb.show) * (room > orb.show && blend < 1 ? blend * 0.4 : blend);
    if (Math.abs(room - orb.show) < 0.004) orb.show = room;
  }

  /* ── Your own stars ─────────────────────────────────────────────── */

  /** A new count: a light leaves the bead and becomes a star. Many at once, or with no beads in sight: it simply appears. */
  setDayTotal(total: number) {
    const before = this.total;
    this.newBorn = true;
    this.total = total;
    const { t } = this.scene;
    if (total < before || total - before > 12) {
      this.flights = [];
      this.born = new Array<number>(starsFor(total)).fill(-9);
    } else {
      for (let n = before; n < total; n++) {
        const star = n % MOST_STARS;
        const from = this.crossing();
        const seat = this.placeOf(star);
        if (from && this.painted && this.scene.map.length && this.flights.length < MOST_FLIGHTS) this.flights.push({ from, to: seat, at: t, star });
        else this.born[star] = t;
      }
    }
    this.ask();
  }

  /** Where beads are counted now, if that is on the screen. */
  private crossing(): [number, number] | null {
    if (!this.middle) return null;
    const y = this.middle.y - window.scrollY + CROSSING[1];
    return y > 0 && y < this.view.h ? [this.middle.x + CROSSING[0], y] : null;
  }

  private placeOf(star: number): [number, number] {
    const { sky, ring } = this.seats[star]!;
    if (!this.middle) return [sky.x, sky.y];
    const e = smooth(0, 1, this.gathered);
    const y = this.middle.y - this.scene.scroll;
    return [sky.x + (this.middle.x + ring.x - sky.x) * e, sky.y + (y + ring.y - sky.y) * e];
  }

  /** True while one of them is on its way. */
  private placeMine(step: number): boolean {
    const { scene } = this;
    const to = this.middle ? 1 : 0;
    this.gathered = this.gl && step ? Math.max(0, Math.min(1, this.gathered + Math.sign(to - this.gathered) * (step / 1.1))) : to;
    if (!scene.map.length || !this.options.whole) {
      scene.near = new Float32Array(0);
      this.flights = [];
      return false;
    }
    // They stand still: worked out again only when a light flies, they gather, or the page takes the string along.
    const still = !this.flights.length && this.gathered === to && !this.newBorn;
    const place = this.middle ? this.middle.y - scene.scroll : 0;
    if (still && place === this.stoodAt && scene.near.length) return false;
    this.stoodAt = place;
    this.newBorn = false;
    const out: number[] = [];
    this.flights = this.flights.filter((f) => {
      const u = (scene.t - f.at) / FLIGHT_SECONDS;
      if (u >= 1) {
        this.born[f.star] = scene.t;
        this.newBorn = true;
        return false;
      }
      f.to = this.placeOf(f.star);
      for (let i = 7; i >= 0; i--) {
        const behind = u - i * 0.028;
        if (behind < 0) continue;
        const [x, y] = flightAt(f, behind);
        out.push(x, y, 17 - i * 1.6, FLYING, 0, 0, GOLD, (1 - i / 8) * 0.95);
      }
      return true;
    });
    this.born.forEach((born, star) => {
      if (born === undefined) return;
      const [x, y] = this.placeOf(star);
      const { sky, ring } = this.seats[star]!;
      out.push(x, y, (this.middle ? ring : sky).size * 1.1, MINE, sky.phase, born, GOLD, 1);
    });
    scene.near = new Float32Array(out);
    return this.flights.length > 0 || this.gathered !== to;
  }

  /** Something quick is on the screen: the page under a finger, a light on its way, a shooting star. */
  private quick(now: number) {
    return this.options.moving && (now - this.movedAt < ON_THE_MOVE || this.scene.meteor !== null || this.flights.length > 0);
  }

  private frame(now: number) {
    this.raf = 0;
    if (this.resting()) {
      this.beat();
      return;
    }
    const { scene } = this;
    const { moving } = this.options;
    const since = now - this.drawnAt;
    const quick = this.quick(now);
    // Not due yet: the timer's next one, or, where no timer runs, the next frame of the screen.
    const timed = moving && !quick;
    if (this.painted && since >= 0 && since < (timed ? 1000 / this.frames - EARLY : this.least)) {
      if (timed) this.beat();
      else this.ask();
      return;
    }
    // A phone that cannot give a picture for every frame gives one for every second frame, and the page scrolls freely.
    if (quick && this.wasQuick && this.painted) {
      this.strain = since > 34 ? this.strain + 1 : Math.max(0, this.strain - 0.34);
      if (this.strain > 10) this.least = STRAINED;
    }
    this.wasQuick = quick;
    this.drawnAt = now;
    const step = Math.min(0.25, Math.max(0, since / 1000));
    // At rest nothing has moved, and there is nothing to look at.
    if (this.scrolled || scene.scroll !== this.scrollY) this.moveBoxes();
    scene.scroll = this.scrollY;
    if (!this.gl) {
      this.placeOrb(1);
      this.placeMine(0);
      // Where this is all there is, the phone is a weak one: fewer pixels, and a scroll stays smooth.
      this.painter.paint(scene, this.unable ? Math.min(1.25, this.dpr) : this.dpr, this.unable);
      return;
    }
    if (moving && this.tooSlow(since)) return;
    // Standing still, time passes only for what has just arrived: the Moon, or a star of your own.
    const arriving = !moving && this.painted && (Boolean(scene.moon && scene.t - scene.moon.born < 1.7) || this.flights.length > 0 || this.gathered !== (this.middle ? 1 : 0));
    if (this.painted && (moving || arriving)) scene.t += step;
    this.placeOrb(this.painted && moving ? 1 - Math.exp(-step * 7) : 1);
    if (moving) this.shootingStar();
    const flying = this.placeMine(step);
    this.gl.draw(scene, this.painted && moving ? 1 - Math.exp(-step / FOLLOW_SECONDS) : 1);
    if (!this.painted) {
      this.painted = true;
      this.live!.style.opacity = "1";
      // Under the moving sky a moment longer, so nothing dims between them.
      window.setTimeout(() => {
        if (!this.painted) return;
        this.still.style.opacity = "0";
        window.setTimeout(() => { if (this.painted) this.still.style.display = "none"; }, 400);
      }, 360);
      this.options.onMoving?.(true);
    }
    if (flying || arriving || this.quick(now)) this.ask();
    else this.beat();
  }

  /** A phone that cannot keep up gets fewer pictures, then a lighter sky, and then only the still one. */
  private tooSlow(since: number): boolean {
    this.seen += 1;
    if (this.seen < 20 || since > 1500) return false;
    this.late = since > (1000 / this.frames) * 2.2 ? this.late + 1 : Math.max(0, this.late - 1);
    if (this.late < 24) {
      // It was only busy for a while, and has long been on time: once more at its own pace.
      if (this.seen > 900 && !this.late && !this.slowed && this.frames < this.pace && this.chances-- > 0) {
        this.frames = this.pace;
        this.seen = 0;
      }
      return false;
    }
    this.late = this.seen = 0;
    if (this.frames > FEWEST_FRAMES) {
      this.frames = Math.max(FEWEST_FRAMES, this.frames / 2);
      return false;
    }
    if (this.slowed) {
      this.gaveUp = this.unable = true;
      this.stopLive();
      return true;
    }
    this.slowed = true;
    this.reshape();
    return false;
  }
  /** How many times a slowed sky may try its own pace again. */
  private chances = 1;

  /** One every 9 to 15 seconds, over open sky only, and never while a finger is busy. */
  private shootingStar() {
    const { scene } = this;
    if (scene.meteor) {
      if (scene.t - scene.meteor.at < METEOR_SECONDS) return;
      scene.meteor = null;
      this.nextMeteor = scene.t + 9 + 6 * Math.random();
      return;
    }
    if (!this.options.meteors || !scene.map.length || scene.t < this.nextMeteor) return;
    this.nextMeteor = scene.t + 2.5;
    if (scene.scroll > 160 || scene.t - this.touchedAt < 3) return;
    for (let i = 0; i < 12; i++) {
      const angle = Math.PI - 0.34 - Math.random() * 0.3;
      const x = this.view.w * (0.4 + 0.6 * Math.random());
      const y = this.barBottom * 0.6 + this.view.h * 0.5 * Math.random();
      const clear = [0, 0.2, 0.4, 0.6, 0.8, 1].every((u) => openness(scene.boxes, x + Math.cos(angle) * METEOR_REACH * u, y + Math.sin(angle) * METEOR_REACH * u) > 0.5);
      if (!clear) continue;
      scene.meteor = { x, y, angle, at: scene.t };
      return;
    }
  }

  destroy() {
    this.dead = true;
    window.clearTimeout(this.timer);
    window.clearTimeout(this.look);
    for (const id of this.following) window.clearTimeout(id);
    cancelAnimationFrame(this.raf);
    for (const off of this.off) off();
    this.gl?.destroy();
    this.live?.remove();
    this.still.remove();
  }
}

/** In a quiet moment, or very soon: a page with something always moving on it may never be quiet. */
function idle(fn: () => void) {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout: 120 });
  else window.setTimeout(fn, 60);
}

/** Seconds into the sky's own weather: another part of it each time, and the same for one moment of one day. */
const hourOf = (date: Date) => (date.getTime() / 1000) % 5400;
