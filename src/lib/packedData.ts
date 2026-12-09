/**
 * The iPhone app keeps its larger data files gzipped (`<file>.gz`, listed in
 * data/packed.json; tools/scripts/prepare-native-web.mjs), because iOS stores
 * an app's files uncompressed on the phone. Here `fetch` is wrapped so a read
 * of `data/x.json` returns `data/x.json.gz` unpacked: every reader keeps asking
 * for the plain file, and nothing changes on Android or the website.
 *
 * Imported first in main.tsx, before anything reads data.
 */
import { Capacitor } from "@capacitor/core";

const MANIFEST = "data/packed.json";

/** The path inside the app of a same-origin data URL ("data/…"), or null. */
export function packedPath(url: string, origin: string): string | null {
  let u: URL;
  try {
    u = new URL(url, origin);
  } catch {
    return null;
  }
  if (u.origin !== origin) return null;
  const path = decodeURIComponent(u.pathname);
  const at = path.indexOf("/data/");
  return at < 0 ? null : path.slice(at + 1);
}

const TYPES: Record<string, string> = { json: "application/json", txt: "text/plain; charset=utf-8" };

export function installPackedData(): void {
  if (typeof window === "undefined" || typeof DecompressionStream === "undefined") return;
  if (Capacitor.getPlatform() !== "ios") return;
  const original = window.fetch.bind(window);
  const origin = window.location.origin;
  let list: Promise<Set<string>> | null = null;
  const packed = () =>
    (list ??= original(`${origin}/${MANIFEST}`)
      .then((res) => (res.ok ? (res.json() as Promise<{ files?: string[] }>) : { files: [] }))
      .then((m) => new Set(m.files ?? []))
      .catch(() => new Set<string>()));

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const path = method === "GET" || method === "HEAD" ? packedPath(url, origin) : null;
    if (!path || path === MANIFEST || !(await packed()).has(path)) return original(input, init);
    const res = await original(`${origin}/${path}.gz`, { method, signal: init?.signal ?? (input instanceof Request ? input.signal : undefined) });
    if (!res.ok) return res;
    const headers = { "content-type": TYPES[path.split(".").pop() ?? ""] ?? "application/octet-stream" };
    if (method === "HEAD" || !res.body) return new Response(null, { status: 200, headers });
    return new Response(res.body.pipeThrough(new DecompressionStream("gzip")), { status: 200, headers });
  };
}

installPackedData();
