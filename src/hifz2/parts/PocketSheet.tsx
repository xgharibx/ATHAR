/** «كيف أصلك في جيبك؟», on Android: in the ear, on the leg, on the wrist; and how it begins without the app being opened. */
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-hot-toast";
import { Switch } from "@/components/ui/Switch";
import { addTile, nameIt, openDoors } from "../pocket";
import { setSettings, useSettings, type InPocket } from "../settings";
import { Sheet } from "./Sheet";

export function PocketSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="كيف أصلك في جيبك؟">
      {open ? <Inside /> : null}
    </Sheet>
  );
}

function Inside() {
  const { pocket } = useSettings();
  const doors = useQuery({ queryKey: ["hifz2", "doors"], queryFn: openDoors, staleTime: 0, gcTime: 0, networkMode: "always" });
  const set = (patch: Partial<InPocket>) => {
    const p = { ...pocket, ...patch };
    // An alert that is neither heard nor felt is none: the other one takes its place.
    if (!p.knocks && !p.buzzes) p[patch.knocks === false ? "buzzes" : "knocks"] = true;
    setSettings({ pocket: p });
  };
  const row = (key: "knocks" | "buzzes" | "wrist", title: string, line: string) => (
    <div className="hz-setting">
      <span><b>{title}</b><small>{line}</small></span>
      <Switch checked={pocket[key]} onCheckedChange={(on) => set({ [key]: on })} aria-label={title} />
    </div>
  );
  const name = async (on: boolean) => {
    await nameIt(on).catch(() => toast.error("لم يتغيّر. أعد المحاولة."));
    void doors.refetch();
  };
  const tile = async () => {
    const r = await addTile();
    if (r === "added" || r === "already") toast.success("«سمّع لي» في الإعدادات السريعة.");
    else if (r === "unavailable") toast("أضفه بنفسك: اسحب الشاشة من أعلاها مرتين، ثم «تعديل»، ثم «سمّع لي».", { duration: 7000 });
  };
  return (
    <div className="hz-ladder hz-reach">
      <h2>كيف أصلك في جيبك؟</h2>
      <p className="hz-dim">كلمة فاتتك أو أُبدلت: نقرة. ثم يذكّرك القارئ بما قبلها، ثم يفتح عليك.</p>
      {row("knocks", "نقرة في أذنك", "تسمعها من السماعة أو من الهاتف.")}
      {row("buzzes", "اهتزاز الهاتف", "تحسّه في جيبك، ولو كان الهاتف صامتًا.")}
      {row("wrist", "نقرة على معصمك", doors.data?.watch ? "ساعتك قريبة، وفيها أثر." : "في ساعتك، أو في سوار يعرض إشعارات هاتفك.")}
      <h3>ابدأ بلا فتح التطبيق</h3>
      <div className="hz-setting">
        <span><b>بصوتك</b><small>يظهر «سمّع لي» بين تطبيقاتك. فقل لمساعد هاتفك: «افتح سمّع لي»، فأسمعك فورًا.</small></span>
        <Switch checked={doors.data?.name ?? false} disabled={!doors.data} onCheckedChange={(on) => void name(on)} aria-label="«سمّع لي» بين تطبيقات الهاتف" />
      </div>
      <div className="hz-setting">
        <span><b>بلمسة</b><small>زرّ في الإعدادات السريعة، والهاتف مقفل.</small></span>
        <button type="button" className="hz-chip" onClick={() => void tile()}>أضفه</button>
      </div>
    </div>
  );
}
