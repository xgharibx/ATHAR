import "@/styles/homePulse.css";

/**
 * The soft gold pulse behind the classic home's greeting.
 *
 * It was a Lottie animation: one circle growing and fading, drawn by script
 * and repainted on every frame (about 60 times a second, for as long as the
 * home screen was open), with a 325 KB library to do it. The same pulse as a
 * CSS transform and opacity animation runs on the compositor: no script and
 * no repaint per frame.
 */
export default function HomePulse() {
  return (
    <div className="home-pulse" aria-hidden="true">
      <span className="home-pulse-dot" />
    </div>
  );
}
