/** What is heard in the pocket, where nothing can be seen: four signs, each played with a touch. */
import type * as React from "react";
import { Check, Droplet, Droplets, Hand } from "lucide-react";
import { tones } from "../lesson/tones";
import { allowSound, knocking } from "../voice";

const SIGNS: Array<{ key: string; icon: React.ReactNode; name: string; what: string; play: () => void }> = [
  { key: "hears", icon: <Droplet size={20} aria-hidden="true" />, name: "قطرة", what: "أسمعك", play: () => void tones.yours() },
  { key: "found", icon: <Droplets size={20} aria-hidden="true" />, name: "قطرتان", what: "وجدتُك", play: () => void tones.right() },
  { key: "knock", icon: <Hand size={20} aria-hidden="true" />, name: "نقرة", what: "انتبه", play: () => knocking() },
  { key: "done", icon: <Check size={20} aria-hidden="true" />, name: "ثلاث", what: "تمّ", play: () => void tones.taken() },
];

export function PocketSigns() {
  return (
    <section className="hz-card" aria-labelledby="hz-heard">
      <div className="hz-head"><b id="hz-heard">ما الذي ستسمعه؟</b><span>المس لتسمعه</span></div>
      <div className="hz-sounds">
        {SIGNS.map((x) => (
          <button key={x.key} type="button" onClick={() => { allowSound(); x.play(); }}>{x.icon}<b>{x.what}</b><small>{x.name}</small></button>
        ))}
      </div>
    </section>
  );
}
