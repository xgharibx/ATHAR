/** The sound around the marks of the last sitting, for «اسمع نفسك»: in memory only, and gone when its record is closed. */
let kept: { at: number; clips: Map<number, Float32Array> } | null = null;

export function keepClips(at: number, clips: Map<number, Float32Array>): void {
  kept = { at, clips };
}
export const clipsOf = (at: number): Map<number, Float32Array> | null => (kept?.at === at ? kept.clips : null);
export function dropClips(at: number): void {
  if (kept?.at === at) kept = null;
}
