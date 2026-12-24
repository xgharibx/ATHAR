/**
 * The classic design's section icons: small windows onto one sky, all in one hand.
 * Drawn here as SVG, never photographed or downloaded, so they look the same on
 * every phone, where an emoji looks different on each.
 *
 * Every window is 48 units wide, lit from the upper left like everything else
 * under the classic sky. They are kept as text and shown as pictures, so each is
 * worked out once however often it appears.
 */

type Stops = Array<[at: number, color: string]>;
const stops = (s: Stops) => s.map(([at, c]) => `<stop offset="${at}" stop-color="${c}"/>`).join("");
const down = (id: string, s: Stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(s)}</linearGradient>`;
const round = (id: string, s: Array<[at: number, color: string, alpha: number]>, cx = 0.5, cy = 0.5, r = 0.5) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${s.map(([at, c, a]) => `<stop offset="${at}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</radialGradient>`;
const dot = (x: number, y: number, r: number, a = 1, c = "#fff") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity="${a}"/>`;
/** A star of four soft points. */
const spark = (x: number, y: number, r: number, c = "#fff4d6", a = 1) => { const k = r * 0.16; return `<path d="M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z" fill="${c}" opacity="${a}"/>`; };
/** The eight-pointed star: two squares, one turned. */
const khatam = (x: number, y: number, r: number, attrs: string) => { const p: string[] = []; for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8 - Math.PI / 2; const d = i % 2 ? r * 0.765 : r; p.push(`${(x + Math.cos(a) * d).toFixed(2)} ${(y + Math.sin(a) * d).toFixed(2)}`); } return `<path d="M${p.join("L")}Z" ${attrs}/>`; };

/** The crescent, thin and open to the upper right. */
const crescent = (x: number, y: number, r: number, c = "#ffeec4") => `<path d="M${x + r * 0.42} ${y - r * 0.91}A${r} ${r} 0 1 0 ${x + r * 0.91} ${y + r * 0.42}A${r * 0.8} ${r * 0.8} 0 0 1 ${x + r * 0.42} ${y - r * 0.91}Z" fill="${c}"/>`;

const frame = (sky: Stops, inside: string, defs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs>${down("s", sky)}<linearGradient id="e" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".72"/><stop offset=".45" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity=".07"/></linearGradient>${round("l", [[0, "#ffffff", 0.24], [1, "#ffffff", 0]], 0.12, 0.05, 0.75)}<clipPath id="c"><rect width="48" height="48" rx="14"/></clipPath>${defs}</defs><g clip-path="url(#c)"><rect width="48" height="48" fill="url(#s)"/>${inside}<rect width="48" height="48" fill="url(#l)"/></g><rect x=".6" y=".6" width="46.8" height="46.8" rx="13.4" fill="none" stroke="url(#e)" stroke-width="1.2"/></svg>`;

const lampGlow = round("g", [[0, "#ffe6a8", 0.95], [0.35, "#ffc561", 0.5], [1, "#ffb340", 0]]);
const warm = round("w", [[0, "#fffbe8", 1], [0.55, "#ffe09a", 1], [1, "#ffbf5e", 1]], 0.42, 0.36, 0.7);

const beads = (() => {
  const out: string[] = [];
  for (let i = 0; i < 13; i++) {
    const a = Math.PI / 2 + ((i + 1) * Math.PI * 2) / 14;
    const [x, y] = [24 + Math.cos(a) * 12.6, 19.8 + Math.sin(a) * 12.6];
    out.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="2.75" fill="url(#b)"/><circle cx="${(x - 0.9).toFixed(2)}" cy="${(y - 1).toFixed(2)}" r=".72" fill="#fff" opacity=".9"/>`);
  }
  return `<circle cx="24" cy="19.8" r="12.6" fill="none" stroke="#e8c77d" stroke-width=".7" opacity=".6"/>${out.join("")}<path d="M24 34.4v3" stroke="#f0cf86" stroke-width="1.1"/><circle cx="24" cy="32.6" r="3.1" fill="url(#w)"/><path d="M21.4 44.6l1.5-7.4h2.2l1.5 7.4z" fill="url(#w)"/><path d="M23.2 44v-5.4M24.8 44v-5.4" stroke="#b77e2c" stroke-width=".5"/>`;
})();

/** One open hand; the other is its mirror. */
const hand = `<path d="M22.9 41.8c-4.9.5-8.4-1.4-10.4-5.4l-3.7-7.1c-.8-1.6.9-3 2.3-1.8l2.3 2.2-3.1-9.1c-.6-1.9 1.9-2.9 2.8-1.1l3.2 7-1.9-10c-.4-2 2.3-2.6 3-.7l2.7 10-.1-9.6c0-2 2.7-2 2.9 0z" fill="url(#h)"/><path d="M13.6 30.2c2.5.4 4.3 1.8 5.1 4.4M16.3 26l1.4 3.1M20.4 26.4l.7 2.9" fill="none" stroke="#b9835a" stroke-width=".7" stroke-linecap="round" opacity=".65"/>`;

const DRAWN = {
  /** Morning: the sun over a hill. */
  dawn: () => frame([[0, "#2c2f6e"], [0.4, "#87508c"], [0.7, "#ee8a5c"], [1, "#ffd08a"]],
    `<circle cx="24" cy="29.5" r="21" fill="url(#g)"/><circle cx="24" cy="29.5" r="8.2" fill="url(#w)"/><path d="M0 34c8-4.6 15-3.6 22-.6s16 3 26-2.2V48H0z" fill="#7c3f68"/><path d="M0 39.5c9-5.4 18-4.2 27-.6 7.5 3 14 2.6 21-.9V48H0z" fill="#321c49"/>${dot(9, 9, 0.7, 0.8)}${dot(38, 7.5, 0.6, 0.7)}${dot(30, 12, 0.45, 0.6)}`, lampGlow + warm),
  /** Evening: a crescent in a violet dusk. */
  dusk: () => frame([[0, "#17123f"], [0.5, "#48297c"], [0.8, "#a05a9c"], [1, "#e79a8e"]],
    `<circle cx="25" cy="19" r="17" fill="url(#g)" opacity=".5"/>${crescent(24, 19.5, 9.4)}${spark(35.5, 11, 3.2)}${dot(11, 10, 0.75)}${dot(9.5, 22, 0.5, 0.7)}${dot(39, 23, 0.55, 0.8)}<path d="M0 39c8-4.5 15-4 22-1.2s16 3 26-2V48H0z" fill="#5c3277"/><path d="M0 43c10-4 19-3 27-.8 7 1.9 14 1.7 21-.5V48H0z" fill="#22143f"/>`, lampGlow),
  /** Sleep: deep night and the Milky Way. */
  night: () => frame([[0, "#04071c"], [0.6, "#0d1a4c"], [1, "#2a3c7c"]],
    `<g filter="url(#f)"><path d="M4 46C14 34 26 22 45 2" stroke="#8ea4ff" stroke-width="12" opacity=".34" fill="none"/><path d="M8 44C17 33 28 22 44 5" stroke="#f3dcff" stroke-width="4.6" opacity=".55" fill="none"/></g>${[[8, 9, 0.8], [15, 15, 0.5], [21, 7, 0.6], [30, 10, 0.5], [38, 17, 0.8], [33, 25, 0.5], [25, 20, 0.6], [28, 15, 0.5], [18, 27, 0.6], [41, 30, 0.6], [12, 23, 0.5], [35, 8, 0.5], [22, 31, 0.5], [6, 30, 0.6]].map(([x, y, r]) => dot(x!, y!, r!, 0.95)).join("")}${spark(13, 12, 3.4, "#dfe8ff")}${spark(36, 22, 2.6, "#ffe9c4")}<path d="M0 41c8-3.5 14-2.5 22-.5s17 1.5 26-2.5V48H0z" fill="#060a22"/>`, `<filter id="f" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2"/></filter>`),
  /** Waking: first light behind the mountains. */
  firstlight: () => frame([[0, "#1d2c63"], [0.45, "#6476b0"], [0.75, "#f1b48c"], [1, "#ffe3b4"]],
    `<circle cx="29" cy="27" r="18" fill="url(#g)"/><path d="M-2 36l11-13 7 7 9-13 10 12 5-5 10 12v14H-2z" fill="#6d6fa0"/><path d="M25 17l-3.2 4.7 2.6 1.2 1.3-1.3 2 2 1.2-1.7z" fill="#fff1dc" opacity=".95"/><path d="M-2 42l9-9 7 6 8-9 9 9 7-6 12 10v7H-2z" fill="#2b2b57"/><path d="M0 40.5c12-2 30-2 48 0" stroke="#ffe9cc" stroke-width="2.4" opacity=".22" fill="none"/>${dot(10, 8, 0.7, 0.8)}${dot(20, 11, 0.5, 0.6)}`, lampGlow),
  /** Dhikr: a string of beads. */
  beads: () => frame([[0, "#06231c"], [1, "#12634b"]], beads, round("b", [[0, "#b9ffdf", 1], [0.4, "#34c08c", 1], [1, "#07573c", 1]], 0.34, 0.3, 0.8) + warm),
  /** Forgiveness: rain on dry land, and what grows from it. */
  rain: () => frame([[0, "#17344f"], [0.6, "#4d7f92"], [1, "#a9c6b4"]],
    `<path d="M10.5 17.5a5.5 5.5 0 0 1 1-10.9 8 8 0 0 1 14.7-1.3 6.3 6.3 0 0 1 9.3 5.4 4.2 4.2 0 0 1-.5 6.8z" fill="#eaf4f6"/><path d="M10.5 17.5a5.5 5.5 0 0 1-3-2.5c9 1.7 20 1.6 30-1.5a4.2 4.2 0 0 1-2.5 4z" fill="#a9c3cd"/><g stroke="#d8f1f8" stroke-width="1.3" stroke-linecap="round" opacity=".9"><path d="M13 21.5l-1.6 4.5M21 21.5l-1.6 4.5M29 21.5l-1.6 4.5M37 20.5l-1.6 4.5M17 27.5l-1.5 4.2M33 27l-1.5 4.2"/></g><path d="M0 38.5c12-3.6 34-3.6 48 0V48H0z" fill="#8a5a34"/><path d="M0 42c14-2.6 34-2.6 48 0v6H0z" fill="#6b4226"/><path d="M24.5 39.5c0-4 0-6-.2-8.5" stroke="#2f8a4b" stroke-width="1.5" stroke-linecap="round" fill="none"/><path d="M24.3 34.5c-4.6.6-6.6-1.6-7-4.7 4.2-.4 6.6 1 7 4.7zM24.4 32.5c.3-4 2.6-6.2 6.8-6.2.2 4-2 6.5-6.8 6.2z" fill="#5fc878"/>`),
  /** Prayer: an arch with its lamp. */
  arch: () => frame([[0, "#06222b"], [1, "#0f5d5b"]],
    `<path d="M8.5 48V25.5C8.5 15.5 16 10.5 24 4.5c8 6 15.5 11 15.5 21V48z" fill="#0a3a40" stroke="#e7c57c" stroke-width="1.5"/><path d="M12.5 48V26.2c0-7.7 5.7-11.7 11.5-16.2 5.8 4.5 11.5 8.5 11.5 16.2V48z" fill="#052329"/><circle cx="24" cy="28" r="14" fill="url(#g)"/><path d="M24 10v10.5" stroke="#f0d390" stroke-width=".9"/><path d="M21.5 21.5h5l-1.3-1.8h-2.4z" fill="#f0d390"/><path d="M20 24.5c0-1.5 1-3 1.7-3h4.6c.7 0 1.7 1.5 1.7 3 0 3.8-1.7 6.3-4 7.5-2.3-1.2-4-3.7-4-7.5z" fill="url(#w)"/><path d="M12.5 43.5h23V48h-23z" fill="#c79c55" opacity=".5"/>`, lampGlow + warm),
  /** The mosque: a dome and a minaret at dusk. */
  dome: () => frame([[0, "#0d2350"], [0.6, "#2d6f8e"], [1, "#f0c08a"]],
    `<circle cx="20" cy="33" r="20" fill="url(#g)" opacity=".65"/>${dot(9, 9, 0.7)}${dot(27, 7, 0.5, 0.8)}${dot(15, 14, 0.5, 0.7)}<path d="M36 48V17.5h5V48z" fill="#0b2a3c"/><path d="M35 23.5h7v1.8h-7zM35.8 17.7l2.7-6.4 2.7 6.4z" fill="#15455a"/><path d="M38.5 11.5V8.8" stroke="#ffe2a4" stroke-width=".9"/><path d="M6 48V33h26v15z" fill="#0f3a4c"/><path d="M8 33.5c0-8.5 5.5-11.8 11-15.7 5.5 3.9 11 7.2 11 15.7z" fill="#1b5f70"/><path d="M8 33.5c0-8.5 5.5-11.8 11-15.7-4 5-5.5 9.5-5.6 15.7z" fill="#2f8693"/><path d="M19 17.8v-3.5" stroke="#ffe2a4" stroke-width="1"/>${crescent(19.3, 11.8, 2.2, "#ffe9b8")}<path d="M16 48v-6.5c0-2 1.5-3.1 3-4.3 1.5 1.2 3 2.3 3 4.3V48z" fill="#ffd88c"/><path d="M9.5 44v-3.2c0-1 .8-1.6 1.5-2.2.7.6 1.5 1.2 1.5 2.2V44zM25.5 44v-3.2c0-1 .8-1.6 1.5-2.2.7.6 1.5 1.2 1.5 2.2V44z" fill="#ffc766" opacity=".85"/>`, lampGlow),
  /** Purity: a drop and its ring. */
  drop: () => frame([[0, "#04304f"], [1, "#1391b2"]],
    `<ellipse cx="24" cy="38" rx="17" ry="4.6" fill="none" stroke="#c8f3ff" stroke-width="1" opacity=".45"/><ellipse cx="24" cy="38" rx="10.5" ry="2.7" fill="none" stroke="#e2faff" stroke-width="1.2" opacity=".8"/><path d="M24 6.5c5 7 9 11.7 9 17.3a9 9 0 0 1-18 0c0-5.6 4-10.3 9-17.3z" fill="url(#d)"/><path d="M18.6 24.5c0 3.2 2 5.5 4.7 6.2" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".9"/>`, round("d", [[0, "#f2fdff", 1], [0.5, "#8fe3f7", 1], [1, "#1f9dc4", 1]], 0.62, 0.78, 0.8)),
  /** The Quran: an open mushaf. */
  mushaf: () => frame([[0, "#06261c"], [1, "#157050"]],
    `<circle cx="24" cy="24" r="21" fill="url(#g)" opacity=".75"/><path d="M5.5 35.5l18.5 4 18.5-4v2.2l-18.5 4.3-18.5-4.3z" fill="#8c5a22"/><path d="M24 17.5c-4.5-3.6-10.5-4.5-17-3.7v20.9c6.5-.8 12.5.1 17 3.7z" fill="#fff6df"/><path d="M24 17.5c4.5-3.6 10.5-4.5 17-3.7v20.9c-6.5-.8-12.5.1-17 3.7z" fill="#f4e2bb"/><path d="M24 17.5v20.9" stroke="#c39a52" stroke-width=".9"/><g fill="none" stroke="#a98146" stroke-width="1" stroke-linecap="round" opacity=".8"><path d="M10.5 19.5c3.7-.1 7 .5 10 2M10.5 23.5c3.7-.1 7 .5 10 2M10.5 27.5c3.7-.1 7 .5 10 2M37.5 19.5c-3.7-.1-7 .5-10 2M37.5 23.5c-3.7-.1-7 .5-10 2M37.5 27.5c-3.7-.1-7 .5-10 2"/></g>${spark(24, 9, 3.6)}`, lampGlow),
  /** Protection, and Ramadan: a lantern. */
  lantern: () => frame([[0, "#210d38"], [1, "#6a2f62"]],
    `<circle cx="24" cy="27" r="19" fill="url(#g)"/><path d="M24 3.5v6" stroke="#f0d08a" stroke-width="1.1"/><circle cx="24" cy="10" r="1.9" fill="none" stroke="#f0d08a" stroke-width="1.1"/><path d="M17.5 18.5c.6-3.7 3.5-5 6.5-6.7 3 1.7 5.9 3 6.5 6.7z" fill="#e2ad4e"/><path d="M15.8 18.5h16.4v2H15.8z" fill="#f7d891"/><path d="M17 20.5h14l2.2 8-2.7 8.5h-13l-2.7-8.5z" fill="#ffdf96"/><path d="M17 20.5h14l2.2 8-2.7 8.5h-13l-2.7-8.5z" fill="url(#w)" opacity=".85"/><path d="M21.5 20.5l-1 8 1 8.5M26.5 20.5l1 8-1 8.5M14.8 28.5h18.4" stroke="#a8691f" stroke-width="1" fill="none"/><path d="M16.5 37h15v2.2h-15zM19 39.2h10l1.5 3.3h-13z" fill="#d79a3c"/>`, lampGlow + warm),
  /** Guidance: one star to follow. */
  guide: () => frame([[0, "#071237"], [0.65, "#1c3f86"], [1, "#6f8fd0"]],
    `<circle cx="24" cy="18" r="17" fill="url(#g)" opacity=".7"/><g transform="rotate(45 24 18.5)" opacity=".75">${spark(24, 18.5, 7.5)}</g>${spark(24, 18.5, 14)}<circle cx="24" cy="18.5" r="2.6" fill="#fff"/>${dot(9, 10, 0.7, 0.9)}${dot(39, 12, 0.6, 0.8)}${dot(37, 27, 0.5, 0.7)}${dot(11, 26, 0.5, 0.7)}<path d="M0 39.5c9-4.5 18-3.5 25-1s15 2 23-1.5V48H0z" fill="#142a60"/><path d="M14 44.5c5-3.4 13-3.6 20-1.2" stroke="#ffe9bd" stroke-width="1.3" stroke-linecap="round" opacity=".5" fill="none"/>`, lampGlow),
  /** Dua: two open hands. */
  hands: () => frame([[0, "#0a2348"], [0.7, "#2a5f9a"], [1, "#6fa3c9"]],
    `<circle cx="24" cy="15" r="18" fill="url(#g)" opacity=".85"/>${spark(24, 9.5, 4.2)}${dot(10, 9, 0.6, 0.8)}${dot(38, 9, 0.6, 0.8)}<g>${hand}</g><g transform="matrix(-1 0 0 1 48 0)">${hand}</g>`, lampGlow + `<linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0d8"/><stop offset="1" stop-color="#dba877"/></linearGradient>`),
  /** Hajj: the Kaaba, plain. */
  kaaba: () => frame([[0, "#12204a"], [0.55, "#54608e"], [1, "#e9c79a"]],
    `<circle cx="25" cy="28" r="19" fill="url(#g)" opacity=".6"/>${dot(9, 9, 0.7, 0.9)}${dot(39, 8, 0.5, 0.7)}<path d="M0 39h48v9H0z" fill="#efe2cc"/><path d="M0 39h48v1.3H0z" fill="#fff" opacity=".6"/><path d="M10 15.5l18-3.2v29L10 38.6z" fill="#1c1917"/><path d="M28 12.3l10.5 4V37L28 41.3z" fill="#0c0a09"/><path d="M10 20.6l18-2.7v3.7l-18 2.4z" fill="#e3b453"/><path d="M28 17.9l10.5 3.2v3.2L28 21.6z" fill="#b1832f"/><path d="M20.5 28.2l4-.4v12.9l-4-.6z" fill="#d9a845"/><path d="M10 15.5l18-3.2 10.5 4" fill="none" stroke="#fff" stroke-width=".6" opacity=".45"/>`, lampGlow),
  /** The Sunnah: a palm in the light of day. */
  palm: () => frame([[0, "#2676b8"], [0.7, "#8fcbe6"], [1, "#f3e2b4"]],
    `<circle cx="36" cy="12" r="13" fill="url(#g)"/><circle cx="36" cy="12" r="5" fill="url(#w)"/><path d="M0 40c12-4 32-4 48 0v8H0z" fill="#d9a75f"/><path d="M21 42c1.5-7.5 1.6-13 .2-20l2.6-.4c1.8 7.2 1.9 13.4 1 20.4z" fill="#7c5230"/><g fill="#2f8f55"><path d="M22.5 22C17 17 11.5 17 6.5 21.5c5.5-1 10 0 16 .5zM22.5 22c-2-7-6.5-9.5-12.5-8.8 5 1.8 8 4.5 12.5 8.8zM22.5 22c5-5.5 10.5-6 16-2-5.7-.6-10 .5-16 2zM22.5 22c1.5-7 5.5-10 11.5-9.8-4.7 2.2-7.3 5-11.5 9.8z"/></g><g fill="#58bd76"><path d="M22.5 22c-5 .5-8.8 3.2-10.5 8 3.5-3.5 6.5-5.5 10.5-8zM22.5 22c5.2.3 9 2.8 11 7.5-3.7-3.3-6.8-5.1-11-7.5zM22.5 22c-.8-6 .4-10 4-13-.8 4.3-1.7 8-4 13z"/></g><circle cx="21" cy="24" r="1.3" fill="#a4501f"/><circle cx="24" cy="24.5" r="1.3" fill="#8a3f16"/>`, lampGlow + warm),
  /** The home: a lit window at night. */
  home: () => frame([[0, "#101c46"], [0.7, "#4a4f8c"], [1, "#c78a7d"]],
    `${crescent(37, 10.5, 4.2)}${dot(9, 9, 0.7, 0.9)}${dot(20, 7, 0.5, 0.7)}<path d="M4 48V27h13v21z" fill="#6d4a55"/><path d="M12 48V18.5h25V48z" fill="#a9714f"/><path d="M12 48V18.5h8V48z" fill="#c08a62"/><path d="M10.5 16.5h28v2.6h-28z" fill="#dba878"/><circle cx="29" cy="28" r="10" fill="url(#g)"/><path d="M25.5 31.5v-4.5c0-2 1.7-3 3.3-4.2 1.6 1.2 3.3 2.2 3.3 4.2v4.5z" fill="#ffe7a8"/><path d="M28.8 23v8.5M25.5 28h6.6" stroke="#8f5a34" stroke-width=".8"/><path d="M15.5 48V39c0-2 1.5-3 3-4 1.5 1 3 2 3 4v9z" fill="#5a3326"/>`, lampGlow),
  /** The adhan: a minaret, and its call going out. */
  minaret: () => frame([[0, "#2a1748"], [0.6, "#a24a72"], [1, "#ffb98a"]],
    `<circle cx="24" cy="19" r="17" fill="url(#g)" opacity=".6"/><g fill="none" stroke="#ffeccb" stroke-linecap="round"><path d="M14.5 14.5a10 10 0 0 0 0 10M33.5 14.5a10 10 0 0 1 0 10" stroke-width="1.7"/><path d="M9.5 11a16 16 0 0 0 0 17M38.5 11a16 16 0 0 1 0 17" stroke-width="1.5" opacity=".6"/></g><path d="M20.5 48V26h7v22z" fill="#3a1d47"/><path d="M20.5 48V26h2.5v22z" fill="#6b3a68"/><path d="M18.5 24h11l-1 2.6h-9z" fill="#ffd79a"/><path d="M21 24v-6h6v6z" fill="#4d2857"/><path d="M22.8 24v-3.2c0-.8.6-1.2 1.2-1.7.6.5 1.2.9 1.2 1.7V24z" fill="#ffd88c"/><path d="M20 18c.2-3.5 2-5 4-6.5 2 1.5 3.8 3 4 6.5z" fill="#7d4675"/><path d="M24 11.5V9" stroke="#ffe2a4" stroke-width=".9"/>${crescent(24.2, 7, 1.9, "#ffe9b8")}`, lampGlow),
  /** Food: dates in a bowl. */
  dates: () => frame([[0, "#2b3a10"], [1, "#7c9130"]],
    `<path d="M33 7c-3 4-4 8-4 13" stroke="#d9e59a" stroke-width="1.2" fill="none"/><g fill="#cfe08a"><path d="M33 7c2 2.5 2.3 5 .7 7.5-1.7-2.3-2-4.8-.7-7.5zM31.5 10.5c-3 .3-4.7 1.9-5.3 4.6 2.8-.1 4.6-1.7 5.3-4.6zM30.5 14c2.6.6 4 2.3 4.3 4.9-2.7-.3-4.2-2-4.3-4.9z"/></g><g><ellipse cx="17" cy="24" rx="5.6" ry="3.6" fill="#6b2f14" transform="rotate(-18 17 24)"/><ellipse cx="29.5" cy="24" rx="5.6" ry="3.6" fill="#7b3a19" transform="rotate(16 29.5 24)"/><ellipse cx="23.5" cy="21" rx="5.6" ry="3.6" fill="#8f4a22"/><path d="M20 19.9c1.7-1 3.5-1.2 5.5-.8M14 23.4c1.2-1 2.6-1.5 4.2-1.5M27.5 22.2c1.7-.2 3.2.2 4.6 1.2" stroke="#e7a873" stroke-width="1" fill="none" stroke-linecap="round" opacity=".85"/></g><path d="M8 26.5h32c-.4 8-6 13.5-16 13.5S8.4 34.5 8 26.5z" fill="#e9d9b8"/><path d="M8 26.5h32l-.3 2.4H8.3z" fill="#fff6e2"/><path d="M12 32.5l3-2.2 3 2.2 3-2.2 3 2.2 3-2.2 3 2.2 3-2.2 3 2.2" stroke="#3a7f86" stroke-width="1.2" fill="none"/><path d="M18 40h12v2.5H18z" fill="#cdb98f"/>`),
  /** Virtue: a star of light. */
  star: () => frame([[0, "#3d2207"], [1, "#b8761a"]],
    `<circle cx="24" cy="24" r="22" fill="url(#g)" opacity=".8"/>${khatam(24, 24, 14.5, `fill="none" stroke="#ffe4a6" stroke-width="1.2"`)}${khatam(24, 24, 10.5, `fill="url(#w)"`)}${khatam(24, 24, 5.2, `fill="#c98a2b" opacity=".55"`)}${spark(39, 9.5, 3)}${dot(9, 38, 0.8, 0.9)}${dot(10, 10, 0.6, 0.7)}`, lampGlow + warm),
  /** Multiplied reward: one star, then more. */
  many: () => frame([[0, "#04282b"], [1, "#12766b"]],
    `<circle cx="29" cy="19" r="18" fill="url(#g)" opacity=".7"/>${khatam(30.5, 17.5, 9, `fill="url(#w)"`)}${khatam(16, 28.5, 5.6, `fill="#ffe4a6"`)}${khatam(29, 36.5, 3.6, `fill="#ffe9bd" opacity=".9"`)}${khatam(9.5, 14.5, 2.8, `fill="#fff1d2" opacity=".8"`)}${dot(39, 32, 0.8, 0.9)}${dot(20, 11, 0.6, 0.8)}${dot(10, 38, 0.7, 0.8)}`, lampGlow + warm),
  /** Good manners, and what is green: an olive branch. */
  branch: () => frame([[0, "#0f2c22"], [1, "#4e8a5c"]],
    `<circle cx="33" cy="13" r="14" fill="url(#g)" opacity=".55"/><path d="M10 40C18 34 27 25 37 9.5" stroke="#e6d9a5" stroke-width="1.5" fill="none" stroke-linecap="round"/><g fill="#a9e0a0"><path d="M15.5 35.8c-6-.2-8.5-3.2-8.3-7.6 5 .4 8 2.8 8.3 7.6zM21.5 30.3c-6.2-1-8.2-4.3-7.3-9 4.9 1.3 7.4 4.1 7.3 9zM27.3 23.8c-5.8-1.9-7.3-5.3-5.7-9.8 4.6 2 6.5 5 5.7 9.8z"/></g><g fill="#6fbf7d"><path d="M17.5 34.2c1.3 5.8 4.9 7.3 9.4 5.9-1.7-4.6-4.7-6.6-9.4-5.9zM23.5 28.2c2 5.6 5.7 6.7 10 4.7-2.2-4.3-5.3-5.8-10-4.7zM29 21.5c2.6 5.2 6.2 5.9 10.1 3.5-2.6-4-5.7-5.2-10.1-3.5zM36.5 10.3c-3.5 1-5.2-.6-5.6-3.8 3.6-.5 5.5.6 5.6 3.8z"/></g><ellipse cx="21" cy="24.8" rx="1.9" ry="2.4" fill="#3c4a22"/><ellipse cx="32" cy="27.3" rx="1.9" ry="2.4" fill="#3c4a22"/>`, lampGlow),
  /** Character: a heart with a light in it. */
  heart: () => frame([[0, "#3a0f33"], [1, "#b9487a"]],
    `<circle cx="24" cy="24" r="20" fill="url(#g)" opacity=".6"/><path d="M24 39.5C12.5 31.5 8.5 26 8.5 20a8.3 8.3 0 0 1 15.5-4 8.3 8.3 0 0 1 15.5 4c0 6-4 11.5-15.5 19.5z" fill="url(#r)"/><path d="M13 20.5c0-3 1.8-5 4.3-5.4" stroke="#fff" stroke-width="1.7" fill="none" stroke-linecap="round" opacity=".85"/>${spark(24, 24.5, 6.2, "#fff6dc")}`, lampGlow + round("r", [[0, "#ffe0b0", 1], [0.45, "#ff9a8b", 1], [1, "#d23f6f", 1]], 0.5, 0.5, 0.65)),
  /** Your own: a pen. */
  pen: () => frame([[0, "#2a1046"], [1, "#8f3a86"]],
    `<circle cx="17" cy="33" r="15" fill="url(#g)" opacity=".6"/><path d="M12 38.5C15 27 24 13.5 39.5 7.5 38.5 20.5 29 31 16.5 35.5z" fill="#fff2dc"/><path d="M12 38.5C15 27 24 13.5 39.5 7.5 32 15 22 25.5 14.5 36.3z" fill="#e6c08a"/><path d="M10.5 41.5c4-9.5 13-22 24-29.5" stroke="#9c6a34" stroke-width="1.1" fill="none" stroke-linecap="round"/><path d="M27 17.5l5.2.3M22.5 23l5.7.3M18.5 28.7l5.2.4" stroke="#c89b62" stroke-width=".8"/><path d="M13 42.5c6 1.5 12-1 17.5-.3 3 .4 5 .6 7.5-.7" stroke="#ffe2a4" stroke-width="1.5" fill="none" stroke-linecap="round"/>${spark(11, 12, 3.2)}${dot(19, 8, 0.6, 0.8)}`, lampGlow),
  /** Everything else: the star that joins to the next. */
  lattice: () => frame([[0, "#14123c"], [1, "#4c4692"]],
    `<g fill="none" stroke="#cfc6ff" stroke-width="1" opacity=".55">${[[0, 0], [48, 0], [0, 48], [48, 48]].map(([x, y]) => khatam(x!, y!, 15, "")).join("")}</g><circle cx="24" cy="24" r="17" fill="url(#g)" opacity=".5"/>${khatam(24, 24, 13, `fill="none" stroke="#ffe4a6" stroke-width="1.3"`)}${khatam(24, 24, 7.5, `fill="url(#w)"`)}`, lampGlow + warm),
  /** The postures of the prayer, plain figures with no face, on a rug. */
  standing: () => frame([[0, "#0a2a3f"], [1, "#2b7f86"]], `<circle cx="24" cy="20" r="18" fill="url(#g)" opacity=".45"/><path d="M5 40.5h38v3.6H5z" fill="#b8453f"/><path d="M5 40.5h38v1.1H5z" fill="#ffd58f"/><g fill="#fff4de"><circle cx="24" cy="12.2" r="3.7"/><path d="M24 17c-4.2 0-6.4 2.6-6.4 6.8V40h12.8V23.8c0-4.2-2.2-6.8-6.4-6.8z"/></g><path d="M18.6 26.5c3.4 1.5 7.4 1.5 10.8 0" stroke="#caa877" stroke-width="2.2" stroke-linecap="round" fill="none"/>`, lampGlow),
  takbir: () => frame([[0, "#0a2a3f"], [1, "#2b7f86"]], `<circle cx="24" cy="20" r="18" fill="url(#g)" opacity=".45"/><path d="M5 40.5h38v3.6H5z" fill="#b8453f"/><path d="M5 40.5h38v1.1H5z" fill="#ffd58f"/><g fill="#fff4de"><circle cx="24" cy="12.2" r="3.7"/><path d="M24 17c-4.2 0-6.4 2.6-6.4 6.8V40h12.8V23.8c0-4.2-2.2-6.8-6.4-6.8z"/></g><path d="M19 20.5l-4.5-3 .8-6M29 20.5l4.5-3-.8-6" stroke="#fff4de" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, lampGlow),
  bowing: () => frame([[0, "#0a2a3f"], [1, "#2b7f86"]], `<circle cx="24" cy="20" r="18" fill="url(#g)" opacity=".45"/><path d="M5 40.5h38v3.6H5z" fill="#b8453f"/><path d="M5 40.5h38v1.1H5z" fill="#ffd58f"/><path d="M31.5 37V23.5L19 22" stroke="#fff4de" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="12.3" cy="21.5" r="3.7" fill="#fff4de"/><path d="M20 24.5l9.5 7" stroke="#caa877" stroke-width="3" stroke-linecap="round" fill="none"/>`, lampGlow),
  prostrating: () => frame([[0, "#0a2a3f"], [1, "#2b7f86"]], `<circle cx="24" cy="20" r="18" fill="url(#g)" opacity=".45"/><path d="M5 40.5h38v3.6H5z" fill="#b8453f"/><path d="M5 40.5h38v1.1H5z" fill="#ffd58f"/><path d="M34.5 36.8L31 28.5 19.5 34" stroke="#fff4de" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M34.5 37.5H40" stroke="#fff4de" stroke-width="5" stroke-linecap="round"/><circle cx="13" cy="36.3" r="3.7" fill="#fff4de"/><path d="M21 34.5l-2.5 4.5h-6" stroke="#caa877" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, lampGlow),
  sitting: () => frame([[0, "#0a2a3f"], [1, "#2b7f86"]], `<circle cx="24" cy="20" r="18" fill="url(#g)" opacity=".45"/><path d="M5 40.5h38v3.6H5z" fill="#b8453f"/><path d="M5 40.5h38v1.1H5z" fill="#ffd58f"/><path d="M30 21.5V34" stroke="#fff4de" stroke-width="8" stroke-linecap="round" fill="none"/><path d="M32 36.5H18" stroke="#fff4de" stroke-width="6.5" stroke-linecap="round"/><circle cx="29.5" cy="12.5" r="3.7" fill="#fff4de"/><path d="M29 24l-8.5 9.5" stroke="#caa877" stroke-width="3" stroke-linecap="round" fill="none"/>`, lampGlow),
  /** Knowledge: books. */
  books: () => frame([[0, "#10233f"], [1, "#3c6a94"]],
    `<circle cx="20" cy="17" r="17" fill="url(#g)" opacity=".5"/><path d="M8 40V17h7v23z" fill="#c9564a"/><path d="M8 21h7v1.8H8zM8 34h7v1.8H8z" fill="#ffd99a"/><path d="M16 40V12h8v28z" fill="#2f9d7f"/><path d="M16 17h8v2h-8zM16 32h8v2h-8z" fill="#ffe4a6"/><path d="M26.5 39.8l-3-21.5 7-1.1 3.5 21.7z" fill="#e4a83f" transform="translate(2.5 .8)"/><path d="M33.5 40l1.4-.2" stroke="none"/><path d="M8 17h2v23H8zM16 12h2.2v28H16z" fill="#fff" opacity=".28"/><path d="M5 40h38v2.6H5z" fill="#8a5a30"/><path d="M5 40h38v.9H5z" fill="#d7a166"/>`, lampGlow),
  /** A story, a record: a scroll. */
  scroll: () => frame([[0, "#33200f"], [1, "#946034"]],
    `<circle cx="24" cy="20" r="19" fill="url(#g)" opacity=".5"/><path d="M13 9h20a4 4 0 0 1 4 4v22H17V13a4 4 0 0 0-4-4z" fill="#fff1d2"/><path d="M13 9a4 4 0 0 0-4 4v3h8v-3a4 4 0 0 0-4-4z" fill="#d9b478"/><path d="M13 35h20a4 4 0 0 0 4 4H17a4 4 0 0 1-4-4z" fill="#e0bd85"/><path d="M37 39a4 4 0 0 0 4-4v-1.5h-8V35a4 4 0 0 0 4 4z" fill="#c79a5a"/><g stroke="#a9793f" stroke-width="1.2" stroke-linecap="round"><path d="M21 15.5h12M21 20h12M21 24.5h12M25 29h8"/></g>`, lampGlow),
} as const;

export type SkyWindow = keyof typeof DRAWN;
export const SKY_WINDOWS = Object.keys(DRAWN) as SkyWindow[];

const made = new Map<SkyWindow, string>();
/** The drawing as an address a picture can show. */
export function skyWindowUrl(name: SkyWindow): string {
  let url = made.get(name);
  if (!url) {
    url = `data:image/svg+xml,${encodeURIComponent(DRAWN[name]())}`;
    made.set(name, url);
  }
  return url;
}
export const skyWindowSvg = (name: SkyWindow): string => DRAWN[name]();

/* ── As finished pictures ─────────────────────────────────────────── */

/** Points to a side: sharp on every phone up to 64 of the page's, and none is shown larger. */
const POINTS = 192;
const pictures = new Map<SkyWindow, string>();
const told = new Set<() => void>();
let queue: SkyWindow[] | null = null;

/** What to show for this window now: its finished picture, or the drawing until there is one. */
export const skyWindowPicture = (name: SkyWindow): string => pictures.get(name) ?? skyWindowUrl(name);

/** Calls `fn` whenever another picture is finished. */
export function onSkyWindows(fn: () => void): () => void {
  told.add(fn);
  return () => { told.delete(fn); };
}

/**
 * Turns the windows into small finished pictures, one in each quiet moment: this one next, and then all the others. The
 * browser works out a drawing's shapes and gradients on the graphics chip when it first comes into view, and everything
 * waits for it: for the twelve on the home of «أفق» that was half a second in the middle of a scroll, on a fast computer.
 */
export function finishWindows(next: SkyWindow): void {
  if (pictures.has(next) || typeof HTMLImageElement === "undefined" || !("decode" in HTMLImageElement.prototype)) return;
  if (queue) {
    if (queue.includes(next)) queue = [next, ...queue.filter((n) => n !== next)];
    return;
  }
  queue = [next, ...SKY_WINDOWS.filter((n) => n !== next)];
  const step = () => quiet(async () => {
    const name = queue!.shift();
    if (!name) return;
    const url = await finished(name).catch(() => null);
    if (url) {
      pictures.set(name, url);
      for (const fn of told) fn();
    }
    step();
  });
  step();
}

/** Worked out by the processor: on the graphics chip it would be the same wait, only earlier. */
async function finished(name: SkyWindow): Promise<string | null> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = POINTS;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  const image = new Image();
  // Without a size of its own, some browsers draw nothing.
  image.src = `data:image/svg+xml,${encodeURIComponent(DRAWN[name]().replace("<svg ", `<svg width="${POINTS}" height="${POINTS}" `))}`;
  await image.decode();
  g.drawImage(image, 0, 0, POINTS, POINTS);
  if (!g.getImageData(POINTS / 2, POINTS / 2, 1, 1).data[3]) return null;
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  return blob && URL.createObjectURL(blob);
}

function quiet(fn: () => void) {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout: 120 });
  else window.setTimeout(fn, 30);
}
