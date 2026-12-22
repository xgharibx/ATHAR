/**
 * The misbaha round the number on «السبحة» (the classic design): 33 glass beads
 * and the شاهد with its tassel. Each count, one bead crosses the gap at the top
 * and lights up amber from inside, so the string itself shows how far this round
 * has come. At 33 a wave of light runs round it once.
 *
 * Only a picture: the button, the count, the vibration and the voice are the
 * page's own. It draws while something moves, and not at all while it rests.
 */
import * as React from "react";
import { useNoorStore } from "@/store/noorStore";
import { useSkyPalette } from "@/components/background/useSkyPalette";
import { standRound } from "@/components/background/sky/dayStars";
import { css, mixRgb, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import "@/styles/livingSky.css";
import { paintBead, paintGlow } from "./beadArt";
import { BEADS, countedInRound, nearestTurn, placeAngle, placesMoved, PLACES, pull, type Spring } from "./misbahaMath";

const SIZE = 304;
export const STRING_R = 119;
const BEAD_R = 10.2;
const AMBER: Rgb = [214, 128, 34];
const BRASS: Rgb = [206, 158, 78];

type Art = { bead: HTMLCanvasElement; lit: HTMLCanvasElement; cap: HTMLCanvasElement; knot: HTMLCanvasElement; glow: HTMLCanvasElement };

export function Misbaha({ count }: { count: number }) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const palette = useSkyPalette();
  const reduceMotion = useNoorStore((s) => s.prefs.reduceMotion);
  const countRef = React.useRef(count);
  const wake = React.useRef<(() => void) | null>(null);

  // The day's stars stand round the string while it is on the page.
  React.useEffect(() => (canvasRef.current ? standRound(canvasRef.current) : undefined), []);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const still = reduceMotion || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = SIZE * scale;
    const { moon, bead } = palette;
    const art: Art = {
      bead: paintBead(BEAD_R, bead, [0, 0, 0], moon, scale),
      lit: paintBead(BEAD_R, AMBER, [150, 78, 8], moon, scale),
      cap: paintBead(BEAD_R * 1.12, BRASS, [40, 26, 4], moon, scale),
      knot: paintBead(BEAD_R * 0.58, BRASS, [40, 26, 4], moon, scale),
      glow: paintGlow(Math.round(BEAD_R * 5.4 * scale)),
    };
    const cord = css(mixRgb(moon, palette.kind === "day" || palette.kind === "paper" ? [120, 88, 40] : [120, 90, 50], 0.6), 0.8);
    const shade = palette.kind === "day" || palette.kind === "paper" ? "rgba(60,46,20,0.2)" : "rgba(0,0,0,0.36)";

    let have = countRef.current;
    let spring: Spring = { at: placesMoved(have), speed: 0 };
    const light = new Float32Array(PLACES);
    const heat = new Float32Array(PLACES);
    const settleLight = (share: number) => {
      const lit = countedInRound(have);
      let moving = false;
      for (let j = 0; j < BEADS; j++) {
        const to = j < lit ? 1 : 0;
        light[j]! += (to - light[j]!) * share;
        if (Math.abs(to - light[j]!) < 0.01) light[j] = to;
        else moving = true;
      }
      return moving;
    };
    settleLight(1);
    let sway = 0;
    let swaySpeed = 0;
    let wave = -1;
    let last = 0;
    let raf = 0;
    let drawnAt = 0;

    const draw = () => {
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.clearRect(0, 0, SIZE, SIZE);
      g.translate(SIZE / 2, SIZE / 2);
      g.strokeStyle = cord;
      g.lineWidth = 1.3;
      g.beginPath();
      g.arc(0, 0, STRING_R, 0, TAU);
      g.stroke();
      const spots = Array.from({ length: PLACES }, (_, j) => {
        const a = placeAngle(j, spring.at);
        return [Math.cos(a) * STRING_R, Math.sin(a) * STRING_R, a] as const;
      });
      g.fillStyle = shade;
      for (const [x, y] of spots) {
        g.beginPath();
        g.ellipse(x + 3, y + 6.5, BEAD_R * 0.95, BEAD_R * 0.8, 0, 0, TAU);
        g.fill();
      }
      const put = (image: HTMLCanvasElement, x: number, y: number, grow = 1) => {
        const s = (image.width / scale) * grow;
        g.drawImage(image, x - s / 2, y - s / 2, s, s);
      };
      const [sx, sy, sa] = spots[BEADS]!;
      g.save();
      g.translate(sx, sy);
      g.rotate(sa + Math.PI / 2 + sway * 0.1);
      g.strokeStyle = "rgba(214,170,92,0.9)";
      g.lineWidth = 0.9;
      for (let i = -3; i <= 3; i++) {
        g.beginPath();
        g.moveTo(i * 0.5, -9);
        g.quadraticCurveTo(i * 1.4 + sway * 3, -18, i * 1.7 + sway * 7, -27);
        g.stroke();
      }
      g.restore();
      put(art.cap, sx, sy);
      put(art.knot, sx + Math.cos(sa) * 9, sy + Math.sin(sa) * 9);
      for (let j = 0; j < BEADS; j++) {
        const [x, y] = spots[j]!;
        const passing = wave >= 0 ? Math.exp(-((wave * (BEADS + 6) - 3 - j) ** 2) / 14) : 0;
        const warm = Math.min(1, heat[j]! + passing);
        const grow = 1 + warm * 0.07;
        if (light[j]! < 1) put(art.bead, x, y, grow);
        if (light[j]! > 0) {
          g.globalAlpha = light[j]!;
          put(art.lit, x, y, grow);
          g.globalAlpha = 1;
        }
        if (warm > 0.02) {
          g.globalCompositeOperation = "lighter";
          g.globalAlpha = warm * 0.85;
          put(art.glow, x, y);
          g.globalAlpha = 1;
          g.globalCompositeOperation = "source-over";
        }
      }
    };

    const frame = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const next = countRef.current;
      if (next !== have) {
        const from = have;
        have = next;
        const goal = placesMoved(next);
        const step = next - from;
        if (step > 0 && step <= 12) {
          heat[countedInRound(next) - 1] = 1;
          swaySpeed += 2.6;
          if (Math.floor(next / BEADS) > Math.floor(from / BEADS)) wave = 0;
          // A new round: the lit beads of the last one go dark again.
          if (from > 0 && Math.floor((next - 1) / BEADS) > Math.floor((from - 1) / BEADS)) light.fill(0);
        } else {
          spring = { at: nearestTurn(spring.at, goal), speed: 0 };
          wave = -1;
        }
      }
      const goal = placesMoved(have);
      if (still) {
        spring = { at: goal, speed: 0 };
        settleLight(1);
        heat.fill(0);
        wave = -1;
        last = 0;
        draw();
        return;
      }
      spring = pull(spring, goal, dt);
      const lighting = settleLight(1 - Math.exp(-dt * 15));
      swaySpeed += (-sway * 60 - swaySpeed * 5) * dt;
      sway += swaySpeed * dt;
      let warm = false;
      for (let j = 0; j < BEADS; j++) {
        heat[j]! *= Math.exp(-dt * 2.1);
        if (heat[j]! > 0.02) warm = true;
        else heat[j] = 0;
      }
      if (wave >= 0) wave = wave >= 1 ? -1 : wave + dt / 1.15;
      const swaying = Math.abs(sway) > 0.012 || Math.abs(swaySpeed) > 0.08;
      // Every frame while a bead is on its way; half of them for the tassel's last swing and a fading light.
      if (spring.at !== goal || lighting || wave >= 0 || !swaying || now - drawnAt > 30) {
        drawnAt = now;
        draw();
      }
      if (spring.at !== goal || lighting || warm || wave >= 0 || swaying) raf = requestAnimationFrame(frame);
      else last = 0;
    };
    wake.current = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      wake.current = null;
    };
  }, [palette, reduceMotion]);

  React.useEffect(() => {
    if (countRef.current === count) return;
    countRef.current = count;
    wake.current?.();
  }, [count]);

  return <canvas ref={canvasRef} aria-hidden="true" data-misbaha="" className="misbaha" style={{ width: SIZE, height: SIZE }} />;
}
