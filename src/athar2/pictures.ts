/**
 * A picture of a message: made small, cut down to its words, and read. The
 * place and hour that a photograph carries inside it are gone once it is drawn
 * again. Only what stays inside the frame is ever read.
 */
import { readOnPhone } from "./outside";
import { askToRead } from "./client";

/** `url`: the picture itself, as a data URL. */
export type Picture = { url: string; width: number; height: number };
/** How much is cut from each side, from 0 to 1. */
export type Edges = { top: number; bottom: number; left: number; right: number };
export const WHOLE: Edges = { top: 0, bottom: 0, left: 0, right: 0 };
/** What is left between two sides is never less than this. */
export const LEAST = 0.08;
const LONGEST = 1_600, HEAVIEST = 30_000_000;

const draw = (image: CanvasImageSource, from: { x: number; y: number; w: number; h: number }): Picture => {
  const scale = Math.min(1, LONGEST / Math.max(from.w, from.h)), canvas = document.createElement("canvas"), width = Math.max(1, Math.round(from.w * scale)), height = Math.max(1, Math.round(from.h * scale));
  canvas.width = width; canvas.height = height;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("no canvas");
  // A clear background would turn black.
  pen.fillStyle = "#fff"; pen.fillRect(0, 0, width, height); pen.imageSmoothingQuality = "high";
  pen.drawImage(image, from.x, from.y, from.w, from.h, 0, 0, width, height);
  return { url: canvas.toDataURL("image/jpeg", 0.86), width, height };
};
const load = (url: string): Promise<HTMLImageElement> => new Promise((ok, no) => { const image = new Image(); image.onload = () => ok(image); image.onerror = () => no(new Error("not a picture")); image.src = url; });

/** Opens what the person chose, or what another app sent. Null when it is no picture that this phone can show. */
export async function openPicture(from: Blob | string): Promise<Picture | null> {
  if (typeof from !== "string" && (!/^image\//.test(from.type || "image/") || from.size > HEAVIEST)) return null;
  let url = "";
  try { url = typeof from === "string" ? from : URL.createObjectURL(from); const image = await load(url); return image.naturalWidth > 8 && image.naturalHeight > 8 ? draw(image, { x: 0, y: 0, w: image.naturalWidth, h: image.naturalHeight }) : null; } catch { return null; } finally { if (typeof from !== "string" && url) URL.revokeObjectURL(url); }
}
/** Only what is inside the frame, drawn anew: the rest is not hidden, it is not there. */
export async function cutPicture(picture: Picture, e: Edges): Promise<Picture> {
  const image = await load(picture.url), w = image.naturalWidth, h = image.naturalHeight;
  return draw(image, { x: e.left * w, y: e.top * h, w: Math.max(1, (1 - e.left - e.right) * w), h: Math.max(1, (1 - e.top - e.bottom) * h) });
}
/** One side moved, the opposite one left where it is. */
export const moved = (e: Edges, side: keyof Edges, to: number): Edges => { const other = side === "top" ? e.bottom : side === "bottom" ? e.top : side === "left" ? e.right : e.left; return { ...e, [side]: Math.min(Math.max(0, to), 1 - LEAST - other) }; };

export type Written = { text: string; /** Some of it could not be read for certain. */ unsure: boolean };
/** Reads the words in a picture: on the phone itself where it can read Arabic, and otherwise on the server. Throws an AskError. */
export async function readWords(picture: Picture, signal?: AbortSignal): Promise<Written> {
  const data = picture.url.slice(picture.url.indexOf(",") + 1);
  return (await readOnPhone(data)) ?? askToRead(data, { signal });
}
