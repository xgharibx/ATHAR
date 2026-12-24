/** «ما يعرفه أثر عنك»: read it, change it, wipe it, and say what Athar may see of your days. */
import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "react-hot-toast";
import { Modal } from "@/components/ui/Modal";
import { askConfirm } from "@/lib/appDialogs";
import { format12h } from "@/lib/prayerSchedule";
import type { RecordName } from "../../supabase/functions/athar2/phone";
import { addNote, changeNote, forgetAll, type Leave, leaveOf, NOTE_LONGEST, NOTES_MOST, removeNote, SCHOOLS, setLeave, setSchool, useAbout } from "./about";
import { Anywhere } from "./Anywhere";
import { FRIDAY, fridayHour, fridayOn, fridayRings, setFridayOn, setFridayRings } from "./fridays";
import { SheetHead } from "./Source";

const RECORDS: Array<[RecordName, string]> = [["prayers", "صلواتك"], ["khatma", "ختمتك وقراءتك"], ["wird", "وِردك"], ["qadaa", "القضاء"], ["reminders", "تذكيراتك"], ["times", "مواقيت الصلاة حيث أنت"]];
const LEAVES: Array<[Leave, string]> = [["ask", "اسألني"], ["always", "دائمًا"], ["never", "لا"]];

/** «خاطرة الجمعة»: whether it is offered, and whether the phone says so. */
function Fridays() {
  const [on, setOn] = React.useState(fridayOn), [rings, setRings] = React.useState(fridayRings);
  const offer = (next: boolean) => { setFridayOn(next); setOn(next); if (!next && rings) void setFridayRings(false).then(() => setRings(false)); };
  const ring = async (next: boolean) => { if (await setFridayRings(next)) setRings(next); else toast.error("لم يسمح الجهاز لأثر بالتذكير."); };
  return (
    <>
      <h3 className="a2-label mt-6">{FRIDAY}</h3>
      <p className="a2-note">أسبوعك كما سجّلته، ونصّ يناسبه، وخطوة صغيرة. يكتبها هاتفك وحده، ولا يُرسل منها شيء.</p>
      <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" className="a2-check" checked={on} onChange={(e) => offer(e.target.checked)} /><span className="a2-words">اعرضها كل جمعة</span></label>
      {on ? <label className="flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" className="a2-check" checked={rings} onChange={(e) => void ring(e.target.checked)} /><span className="a2-words">نبّهني بها، {format12h(fridayHour())}</span></label> : null}
    </>
  );
}

export function AboutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const about = useAbout(), [more, setMore] = React.useState(""), full = about.notes.length >= NOTES_MOST;
  const wipe = async () => { if (await askConfirm({ title: "حذف كل ما يعرفه أثر عنك؟", body: "ستُحذف الأشياء التي طلبت تذكّرها، وتعود الأذونات كما كانت.", confirmLabel: "احذف", danger: true })) forgetAll(); };
  return (
    <Modal open={open} onClose={onClose} ariaLabel="ما يعرفه أثر عنك" portalClassName="z-(--z-cover-sheet)" focusSheetOnOpen>
      <SheetHead onClose={onClose}><h2 className="a2-lead">ما يعرفه أثر عنك</h2></SheetHead>
      <div className="a2 min-h-0 flex-1 overflow-y-auto px-5 pb-7" dir="rtl">
        <Dialog.Description className="a2-words">هذه القائمة هي كل ما يعرفه أثر عنك. لا يضيف إليها شيئًا من نفسه، وهي محفوظة على جهازك وحده.</Dialog.Description>
        <h3 className="a2-label mt-5">ما طلبت أن يتذكّره</h3>
        <p className="a2-note">يُرسل مع كل سؤال إلى OpenAI ليناسبك الجواب، دون اسمك أو حسابك.</p>
        <ul className="mt-1">
          {about.notes.map((n) => (
            <li key={n.id} className="a2-row flex items-center gap-2">
              <input defaultValue={n.text} maxLength={NOTE_LONGEST} onBlur={(e) => changeNote(n.id, e.target.value)} aria-label="ما يتذكّره أثر" style={{ fontSize: "max(16px, 1rem)" }} className="a2-field min-w-0 flex-1" />
              <button type="button" onClick={() => removeNote(n.id)} aria-label={`احذف «${n.text}»`} className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-(--muted)"><Trash2 size={17} aria-hidden="true" /></button>
            </li>
          ))}
          {!about.notes.length ? <li className="a2-words py-3">لا شيء بعد. قل لأثر مثلًا: «تذكّر أني مبتدئ في الحفظ».</li> : null}
        </ul>
        {full ? <p className="a2-note">امتلأت القائمة. احذف شيئًا لتضيف غيره.</p> : (
          <form className="mt-2 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (addNote(more)) setMore(""); }}>
            <input value={more} onChange={(e) => setMore(e.target.value)} maxLength={NOTE_LONGEST} placeholder="أضف شيئًا يتذكّره" aria-label="أضف شيئًا يتذكّره أثر" style={{ fontSize: "max(16px, 1rem)" }} className="a2-field min-w-0 flex-1" />
            <button type="submit" disabled={!more.trim()} aria-label="أضف" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-(--stroke) text-(--a2-gold) disabled:opacity-45"><Plus size={18} aria-hidden="true" /></button>
          </form>
        )}
        <h3 className="a2-label mt-6">مذهبك</h3>
        <p className="a2-note">ليظهر قوله أولًا حين تُعرض الأقوال. يبقى على جهازك، ولا يُرسل.</p>
        <div className="a2-steps mt-2">{SCHOOLS.map((s) => <button key={s} type="button" aria-pressed={about.school === s} onClick={() => setSchool(about.school === s ? null : s)} className={`a2-chip min-h-11! ${about.school === s ? "is-gold" : ""}`}>{s}</button>)}</div>
        <h3 className="a2-label mt-6">ما قد يراه من يومك</h3>
        <p className="a2-note">لا يرى شيئًا إلا إذا سألته عنه. وترى النص قبل أن يُرسل، ما لم تختر «دائمًا».</p>
        <ul className="mt-1">
          {RECORDS.map(([record, name]) => (
            <li key={record} className="a2-row">
              <fieldset className="flex flex-wrap items-center gap-2">
                <legend className="a2-words float-start me-auto font-semibold">{name}</legend>
                {LEAVES.map(([leave, label]) => <button key={leave} type="button" aria-pressed={leaveOf(record) === leave} onClick={() => setLeave(record, leave)} className={`a2-chip min-h-11! ${leaveOf(record) === leave ? "is-gold" : ""}`}>{label}</button>)}
              </fieldset>
            </li>
          ))}
        </ul>
        <Fridays />
        <Anywhere />
        {about.notes.length || Object.keys(about.leave).length || about.school ? <button type="button" onClick={() => void wipe()} className="a2-note mt-4 min-h-11 underline underline-offset-4">احذف كل ما يعرفه عني</button> : null}
      </div>
    </Modal>
  );
}
