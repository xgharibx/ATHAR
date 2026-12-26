/** The listener's own files, in the app: the Quran's words by their sounds, and the table of innocent confusions. */

import { fetchGz } from "@/quran2/data/gzJson";

const BASE = import.meta.env.BASE_URL ?? "/";

let words: Promise<Uint8Array> | null = null;
let voices: Promise<string> | null = null;

/** Every word of the Quran with its sounds (tools/scripts/hifz2/words.mjs). */
export function loadWords(): Promise<Uint8Array> {
  words ??= fetchGz(`${BASE}data/hifz2/words.bin.gz`).catch((error) => {
    words = null;
    throw error;
  });
  return words;
}

/** How often people who recite rightly are heard to say one sound as another. */
export function loadVoices(): Promise<string> {
  voices ??= fetch(`${BASE}data/hifz2/voices.txt`)
    .then((res) => {
      if (!res.ok) throw new Error(`voices: HTTP ${res.status}`);
      return res.text();
    })
    .catch((error) => {
      voices = null;
      throw error;
    });
  return voices;
}
