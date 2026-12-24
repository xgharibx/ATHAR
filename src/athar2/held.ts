/**
 * What was playing when the voice began. It is hushed, so that the two can
 * hear each other, and it goes on when the voice ends, unless the person asked
 * for something else of it meanwhile.
 */
import { getListenState, pauseListen, resumeListen } from "@/lib/listen/player";
import { getRadioState, playRadio, stopRadio } from "@/lib/radioPlayer";

export type Held = { track: boolean; radio: number | null };
let held: Held | null = null;
export const heldSound = (): Held | null => held;
export function holdSound(): void {
  const l = getListenState(), r = getRadioState(), track = l.status === "playing" || l.status === "loading", radio = r.playing || r.loading ? r.stationIdx : null;
  if (!track && radio === null) return;
  held = { track, radio };
  if (track) pauseListen();
  if (radio !== null) stopRadio();
}
/** The person has asked for something of what plays: it is no longer only hushed. */
export function forgetHeld(): void { held = null; }
/** Goes on with what was hushed. */
export function letSound(): void {
  const was = held;
  held = null;
  if (was?.track) resumeListen(); else if (was && was.radio !== null) playRadio(was.radio);
}
