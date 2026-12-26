/**
 * Putting the listener on the device, once. It hears with the tajweed engine's own
 * model (src/quran2/tajweed/engine.ts): whoever has that engine downloads nothing
 * more on the website, and only sees it copied to Android's own ear.
 */
import { Capacitor } from "@capacitor/core";
import { cacheGet, cachePut } from "@/quran2/data/cache";
import { ENGINE_FILES, fetchVerified } from "@/quran2/tajweed/engine";

export const isNativeEar = (): boolean => Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("AtharEar");

/** What the download weighs, in megabytes: on Android only the model, elsewhere what runs it too. */
export const earMegabytes = (): number =>
  Math.round((ENGINE_FILES.model.bytes + (isNativeEar() ? 0 : ENGINE_FILES.wasm.bytes)) / 1_000_000);

export function earSupported(): boolean {
  return (
    isNativeEar() ||
    (typeof WebAssembly !== "undefined" &&
      typeof Worker !== "undefined" &&
      typeof AudioWorkletNode !== "undefined" &&
      typeof DecompressionStream !== "undefined" &&
      Boolean(globalThis.crypto?.subtle) &&
      Boolean(navigator.mediaDevices?.getUserMedia))
  );
}

/** The engine's files are here already: nothing is left to download. */
export async function earFilesHere(): Promise<boolean> {
  const files = isNativeEar() ? [ENGINE_FILES.model] : [ENGINE_FILES.model, ENGINE_FILES.wasm];
  return (await Promise.all(files.map((f) => cacheGet<ArrayBuffer>(f.key)))).every(Boolean);
}

export async function earInstalled(): Promise<boolean> {
  return isNativeEar() ? (await import("./nativeEar")).nativeModelReady() : earFilesHere();
}

/** Download what is missing; progress from 0 to 1. */
export async function installEar(onProgress: (share: number) => void, signal?: AbortSignal): Promise<void> {
  const native = isNativeEar();
  const files = native ? [ENGINE_FILES.model] : [ENGINE_FILES.wasm, ENGINE_FILES.model];
  const total = files.reduce((n, f) => n + f.bytes, 0);
  let done = 0;
  const step = (n: number) => {
    done += n;
    onProgress(Math.min(1, done / total));
  };
  let model: ArrayBuffer | undefined;
  for (const file of files) {
    let bytes = await cacheGet<ArrayBuffer>(file.key);
    if (bytes) step(file.bytes);
    else {
      bytes = await fetchVerified(file, step, signal);
      // Android keeps the model with its own ear; elsewhere it stays here.
      if (!native) {
        await cachePut(file.key, bytes);
        if (!(await cacheGet<ArrayBuffer>(file.key))) throw new Error("storage: the device did not keep the file");
      }
    }
    if (file === ENGINE_FILES.model) model = bytes;
  }
  if (native && model) await (await import("./nativeEar")).putNativeModel(model);
}
