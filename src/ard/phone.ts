/** Is this a phone or a tablet? There an answer goes to the messenger by the phone's own sheet, and Athar may be installed. An iPad says that it is a Mac. */
export const onPhone = (): boolean => /Android|iPhone|iPad|OpenHarmony|Mobile/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
