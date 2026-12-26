/** Before the first lesson: how it goes, and its signs, each heard with a touch. */
import type * as React from "react";
import { Check, Droplet, Droplets, Hand } from "lucide-react";
import { arDigits } from "@/quran2/data/arabic";
import sayings from "../lesson/sayings.json";
import { tones } from "../lesson/tones";
import { allowSound, knocking } from "../voice";
import { TeacherSelect } from "./TeacherSelect";

export function Signs({ name, onStart }: { name: string; onStart: () => void }) {
  const signs: Array<{ key: string; icon: React.ReactNode; name: string; what: string; play: () => void }> = [
    { key: "yours", icon: <Droplet size={20} aria-hidden="true" />, name: "قطرة", what: "دورك", play: () => void tones.yours() },
    { key: "right", icon: <Droplets size={20} aria-hidden="true" />, name: "قطرتان", what: "صحيحة", play: () => void tones.right() },
    { key: "taken", icon: <Check size={20} aria-hidden="true" />, name: "ثلاث", what: "صارت لك", play: () => void tones.taken() },
    { key: "knock", icon: <Hand size={20} aria-hidden="true" />, name: "نقرة", what: "نعيدها معًا", play: knocking },
  ];
  return (
    <div className="hz-scroll hz-signs">
      <section className="hz-card">
        <h2>أغمض عينيك إن شئت</h2>
        <p className="hz-line">يقرأ عليك المعلّم، ثم دورك. تردّد بعده والنص أمامك، ثم يخفّ النص، ثم من حفظك. وإذا صحّت مرتين متتاليتين بلا عون انتقلنا. ولا تحتاج إلى لمس الشاشة.</p>
        <TeacherSelect />
      </section>
      <section className="hz-card" aria-labelledby="hz-signs">
        <div className="hz-head"><b id="hz-signs">أربع إشارات</b><span>المس لتسمعها</span></div>
        <div className="hz-sounds">
          {signs.map((x) => (
            <button key={x.key} type="button" onClick={() => { allowSound(); x.play(); }}>{x.icon}<b>{x.what}</b><small>{x.name}</small></button>
          ))}
        </div>
      </section>
      <section className="hz-card hz-hadith">
        <p>«{sayings.fives.text}»</p>
        <small>أبو بكر بن عيّاش، عن عاصم إمام قراءتنا. {sayings.fives.book}، ص {arDigits(sayings.fives.page)}</small>
      </section>
      <button type="button" className="hz-btn is-wide" onClick={() => { allowSound(); onStart(); }}>ابدأ: {name}</button>
    </div>
  );
}
