/**
 * Screens laid in the history without having been on the glass: an iPhone would
 * take the page that is there for their picture, and show it beneath the swipe
 * (AtharBridgeViewController, BackPictures). It is told in step with the
 * history itself, which a plugin's call would not be.
 */
export function withoutBackPictures(lay: () => void): void {
  const pictures = (window as { webkit?: { messageHandlers?: { backPictures?: { postMessage(on: boolean): void } } } }).webkit?.messageHandlers?.backPictures;
  pictures?.postMessage(false);
  lay();
  pictures?.postMessage(true);
}
