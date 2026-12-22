/** What both painters are given: the moving one (skyGl) and the still one (skyStill). */
import type { QuietBox, SkyPalette, SkyShape } from "./skyMath";

/** A painting that arrived `born` seconds in, and fades in from there. */
export type Sprite = { canvas: HTMLCanvasElement; born: number };
/** A shooting star: where it starts, which way it goes (radians), and when. */
export type Meteor = { x: number; y: number; angle: number; at: number };

export type SkyScene = {
  shape: SkyShape;
  map: Float32Array;
  /** Your own stars, and the lights flying to them: as in the map, but already where they are on the screen. */
  near: Float32Array;
  palette: SkyPalette;
  /** Seconds since the sky appeared. It stops while nobody can see it. */
  t: number;
  /** Which weather, and which stretch of the Milky Way: another each time the app opens. */
  hour: number;
  scroll: number;
  /** Where the words are. */
  boxes: readonly QuietBox[];
  /** The Moon, or the sun of a day sky. `show`: how much of it there is room for. */
  orb: { x: number; y: number; r: number; show: number; sun: boolean; lit: number } | null;
  moon: Sprite | null;
  meteor: Meteor | null;
};

export const METEOR_SECONDS = 0.9;
export const METEOR_REACH = 215;

export const arriving = (s: Sprite, t: number) => Math.min(1, Math.max(0, (t - s.born) / 1.6));
