/**
 * «القرآن الكريم» — the section's own files that are stored gzipped
 * (public/data/quran2/madina-layout.json.gz and tajweed/NNN.json.gz).
 *
 * The website and the iPhone app have them under that name. The Android app
 * does not: Android's build unpacks every `*.gz` file it puts in an app and
 * drops the suffix, so there `x.json.gz` is «x.json», and asking for the first
 * is a 404. So: the .gz, and when it is not there, the same path without it.
 *
 * It is used in the tajweed worker too, where nothing of the page is at hand
 * (src/lib/packedData.ts wraps the page's own fetch only).
 */
export async function fetchGz(url: string): Promise<Uint8Array> {
  const packed = await fetch(url);
  const res = packed.ok ? packed : await fetch(url.replace(/\.gz$/, ""));
  if (!res.ok) throw new Error(`${url}: HTTP ${packed.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // The .gz as it is; or its text, already unpacked by the server or by Android's build.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return bytes;
}

export async function fetchGzJson<T>(url: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await fetchGz(url))) as T;
}
