/**
 * The pictures the classic sky is drawn from: the noise its clouds and mist are made of,
 * and the Milky Way. They are drawn once, on a computer (tools/scripts/sky-pictures.html).
 *
 * Phones used to draw them at every start. One graphics chip (Adreno 610) got the noise
 * wrong at one point in ten, and scattered squares over the clouds.
 */
import air from "@/assets/sky/air.webp";
import phone from "@/assets/sky/phone.webp";
import wide from "@/assets/sky/wide.webp";

/** `w` and `h`: the size of what is read out of it. `middle`: how far up the Milky Way's own middle is. */
export type SkyPicture = { url: string; w: number; h: number; middle: number };
export const AIR_PICTURE: SkyPicture = { url: air, w: 512, h: 512, middle: 0.5 };
const PHONE: SkyPicture = { url: phone, w: 1024, h: 1024, middle: 0.4429 };
const WIDE: SkyPicture = { url: wide, w: 2048, h: 1024, middle: 0.5 };
export const bandPicture = (width: number): SkyPicture => (width < 700 ? PHONE : WIDE);

/** Read away from the page's own work where the browser can, and as plain numbers: no colours put right, nothing thinned by its alpha. */
export async function readPicture({ url }: SkyPicture): Promise<TexImageSource> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`The sky's picture did not come: ${answer.status}`);
  const blob = await answer.blob();
  try {
    return await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  } catch {
    // An older Safari knows no such choices.
    const image = new Image();
    const src = URL.createObjectURL(blob);
    try {
      image.src = src;
      await image.decode();
      return image;
    } finally {
      URL.revokeObjectURL(src);
    }
  }
}
