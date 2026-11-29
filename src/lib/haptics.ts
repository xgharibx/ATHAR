import { Capacitor, registerPlugin } from "@capacitor/core";
import { Haptics, ImpactStyle } from "@capacitor/haptics";

/**
 * The one vibration in Athar: a count of a dhikr or a tasbeeh.
 *
 * Nothing else in the app vibrates (tabs, buttons, menus, favourites,
 * switching designs…). Counting is the one place where feeling each count
 * helps: you can keep counting without looking at the screen.
 *
 * - Soft by default; «قوة الاهتزاز» in Settings gives light, medium or strong,
 *   played as the phone's own strength (Android: a click scaled by strength, or
 *   the motor's amplitude; iPhone: the Taptic Engine's intensity).
 * - Never while the phone is on silent: Android's ringer mode and the iPhone's
 *   silent switch are read natively at the moment of the count. A browser
 *   cannot read either; the website vibrates where the browser allows it.
 *
 * What a count feels like:
 *   tap   — every count: one tap;
 *   round — every 33rd and 100th count (without a target reached): two taps;
 *   done  — the count reaches its target: three taps, the last a little fuller.
 */
export type HapticStrength = "off" | "light" | "medium" | "strong";
export type CountPulse = "tap" | "round" | "done";
export type HapticPrefs = { enableHaptics?: boolean; hapticStrength?: HapticStrength };

/** The strength a new install starts with. */
export const DEFAULT_HAPTIC_STRENGTH: Exclude<HapticStrength, "off"> = "light";

/** Time between the taps of one pulse. */
export const PULSE_GAP_MS = 100;

/** What a count should feel like, or nothing when the number did not go up (a finished dhikr tapped again). */
export function pulseFor(next: number, before: number, target: number | null): CountPulse | null {
  if (!(next > before)) return null;
  if (target !== null && target > 0 && next >= target) return before < target ? "done" : null;
  if (next % 100 === 0 || next % 33 === 0) return "round";
  return "tap";
}

const LEVEL: Record<Exclude<HapticStrength, "off">, number> = { light: 0.45, medium: 0.7, strong: 1 };

/** How strong each tap of a pulse is, from 0 to 1. */
export function intensitiesFor(pulse: CountPulse, strength: Exclude<HapticStrength, "off">): number[] {
  const base = LEVEL[strength];
  if (pulse === "tap") return [base];
  if (pulse === "round") return [base, base];
  return [base, base, Math.min(1, base + 0.25)];
}

/** The Vibration API pattern for a pulse: the motor runs longer for a stronger tap. */
export function webPatternFor(pulse: CountPulse, strength: Exclude<HapticStrength, "off">): number[] {
  const on = (intensity: number) => Math.round(8 + intensity * 22);
  const pattern: number[] = [];
  intensitiesFor(pulse, strength).forEach((intensity, i) => {
    if (i > 0) pattern.push(PULSE_GAP_MS);
    pattern.push(on(intensity));
  });
  return pattern;
}

type PulseOptions = { intensities: number[]; gapMs: number };
type NativeHaptics = { pulse(options: PulseOptions): Promise<void>; prepare(): Promise<void> };

let androidHaptics: NativeHaptics | null = null;
let iosHaptics: NativeHaptics | null = null;
/** Set once an app build without the native haptics has been detected. */
let nativeMissing = false;

function nativePlugin(os: string): NativeHaptics | null {
  if (nativeMissing) return null;
  if (os === "android") return (androidHaptics ??= registerPlugin<NativeHaptics>("NativeHaptics"));
  if (os === "ios") return (iosHaptics ??= registerPlugin<NativeHaptics>("AtharHaptics"));
  return null;
}

function playWeb(pattern: number[]): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  // Browsers refuse (and warn about) vibration before the first tap.
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (activation && !activation.hasBeenActive) return;
  try {
    navigator.vibrate(pattern.length === 1 ? pattern[0]! : pattern);
  } catch {
    /* vibration unavailable */
  }
}

/** An app build from before the native haptics: the iPhone's plain impacts, or the Vibration API. */
function playFallback(os: string, pulse: CountPulse, strength: Exclude<HapticStrength, "off">): void {
  if (os === "ios") {
    intensitiesFor(pulse, strength).forEach((intensity, i) => {
      const style = intensity < 0.55 ? ImpactStyle.Light : intensity < 0.85 ? ImpactStyle.Medium : ImpactStyle.Heavy;
      const fire = () => void Haptics.impact({ style }).catch(() => {});
      if (i === 0) fire();
      else setTimeout(fire, i * PULSE_GAP_MS);
    });
    return;
  }
  playWeb(webPatternFor(pulse, strength));
}

/** Play a pulse at a strength (Settings' preview uses this directly). */
export function playPulse(pulse: CountPulse, strength: Exclude<HapticStrength, "off">): void {
  const os = Capacitor.getPlatform();
  const plugin = nativePlugin(os);
  if (plugin) {
    plugin.pulse({ intensities: intensitiesFor(pulse, strength), gapMs: PULSE_GAP_MS }).catch(() => {
      if (nativeMissing) return;
      nativeMissing = true;
      playFallback(os, pulse, strength);
    });
    return;
  }
  playFallback(os, pulse, strength);
}

/** The user's strength, or nothing when vibration is off. */
export function countStrength(prefs: HapticPrefs): Exclude<HapticStrength, "off"> | null {
  if (prefs.enableHaptics === false) return null;
  const strength = prefs.hapticStrength ?? DEFAULT_HAPTIC_STRENGTH;
  return strength === "off" ? null : strength;
}

/**
 * The vibration for a count: call it after counting, with the number before
 * and after and the target (null when counting freely).
 */
export function countHaptic(prefs: HapticPrefs, next: number, before: number, target: number | null): void {
  const strength = countStrength(prefs);
  if (!strength) return;
  const pulse = pulseFor(next, before, target);
  if (pulse) playPulse(pulse, strength);
}

/**
 * Get ready to count (a counter came on screen): the iPhone reads its silent
 * switch now, so the first count already knows it.
 */
export function prepareCountHaptics(prefs: HapticPrefs): void {
  if (!countStrength(prefs)) return;
  const os = Capacitor.getPlatform();
  if (os !== "ios") return;
  nativePlugin(os)?.prepare().catch(() => {});
}
