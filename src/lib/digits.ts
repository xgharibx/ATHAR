/** Typed numbers: Arabic and Persian digits read as Western ones (see NumberField). */

/** "١٢٣", "۱۲۳" → "123"; anything else is left as it is. */
export function toLatinDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** Western digits only (and, with `decimal`, one point: "٫" and "," count as one). */
export function cleanNumberText(text: string, decimal = false): string {
  const latin = toLatinDigits(text);
  if (!decimal) return latin.replace(/\D/g, "");
  const unified = latin.replace(/[٫,]/g, ".").replace(/[^\d.]/g, "");
  const point = unified.indexOf(".");
  return point < 0 ? unified : unified.slice(0, point + 1) + unified.slice(point + 1).replace(/\./g, "");
}
