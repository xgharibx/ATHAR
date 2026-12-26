/** «ذكّرني بوردي»: after which prayer, or at which hour. On phones only. */
import * as React from "react";
import { Capacitor } from "@capacitor/core";
import { TimeField } from "@/components/ui/Pickers";
import { syncRing } from "../ring";
import { setSettings, useSettings, type Ring } from "../settings";

const AFTER: Array<{ after: "Fajr" | "Asr" | "Maghrib" | "Isha"; label: string }> = [{ after: "Fajr", label: "بعد الفجر" }, { after: "Asr", label: "بعد العصر" }, { after: "Maghrib", label: "بعد المغرب" }, { after: "Isha", label: "بعد العشاء" }];

export function RingCard() {
  const { ring } = useSettings();
  const [refused, setRefused] = React.useState(false);
  if (!Capacitor.isNativePlatform()) return null;
  const choose = async (next: Ring | null) => {
    setSettings({ ring: next });
    const may = await syncRing({ ask: next !== null });
    setRefused(next !== null && !may);
    if (next !== null && !may) setSettings({ ring: null });
  };
  const hour = ring && "at" in ring ? ring.at : null;
  return (
    <section className="hz-card hz-set" aria-label="التذكير">
      <div className="hz-head"><b>ذكّرني بوردي</b></div>
      <div className="hz-chips">
        <button type="button" className={`hz-chip${ring === null ? " is-on" : ""}`} aria-pressed={ring === null} onClick={() => void choose(null)}>بلا تذكير</button>
        {AFTER.map((x) => {
          const on = ring !== null && "after" in ring && ring.after === x.after;
          return <button key={x.after} type="button" className={`hz-chip${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => void choose({ after: x.after })}>{x.label}</button>;
        })}
        <button type="button" className={`hz-chip${hour ? " is-on" : ""}`} aria-pressed={hour !== null} onClick={() => void choose({ at: hour ?? "20:00" })}>في ساعة</button>
      </div>
      {hour ? <div className="hz-hour"><span>الساعة</span><TimeField value={hour} aria-label="ساعة التذكير" onChange={(e) => e.target.value && void choose({ at: e.target.value })} className="q2-time-field" /></div> : null}
      {refused ? <p className="hz-dim" role="alert">الهاتف لا يسمح لأثر بالإشعارات. اسمح بها من إعداداته، ثم اختر ثانيةً.</p>
        : ring ? <p className="hz-dim">كلمة واحدة في اليوم، ولا تأتيك في يوم أتممتَ فيه وردك.</p> : null}
    </section>
  );
}
