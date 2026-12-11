/** "٥٣٢", "۵۳۲" or "532" → 532; anything else, or a page outside 1–604 → null. */
export function parsePageNumber(raw: string): number | null {
  const digits = raw
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  if (!/^\d{1,3}$/.test(digits)) return null;
  const n = Number(digits);
  return n >= 1 && n <= 604 ? n : null;
}
