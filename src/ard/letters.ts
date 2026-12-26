/** Each printed page of the Madina mushaf has letters of its own: a font, fetched when its page is near. */

/** Those that are here: the font's name, by page. */
export const families = new Map<number, string>();
const coming = new Map<number, Promise<string>>();

/** A page's own letters: asked for once, also before the page is opened, so that they are there when it is. */
export function letters(page: number): Promise<string> {
  let x = coming.get(page);
  if (!x) {
    x = fetchLetters(page);
    coming.set(page, x);
    x.then((f) => families.set(page, f), () => coming.delete(page));
  }
  return x;
}

/** The King Fahd Complex's own font of this page, from where the app has it too (quran2/data/madina.ts); the browser keeps it. */
async function fetchLetters(page: number): Promise<string> {
  const family = `q2-madina-p${page}`;
  const res = await fetch(`https://static.qurancdn.com/fonts/quran/hafs/v2/woff2/p${page}.woff2`);
  if (!res.ok) throw new Error(`font: HTTP ${res.status}`);
  const face = new FontFace(family, await res.arrayBuffer(), { display: "block" });
  await face.load();
  document.fonts.add(face);
  return family;
}
