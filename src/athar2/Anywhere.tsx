/** «من أي مكان»: the ways to Athar from outside the app, on this phone. */
import * as React from "react";
import { Capacitor } from "@capacitor/core";
import { toast } from "react-hot-toast";
import { addTile, addWidget } from "./outside";

type Way = { name: string; how: string; add?: () => Promise<void> };
const TILE = { added: "أُضيف الزر إلى الإعدادات السريعة", already: "الزر موجود من قبل", no: "", unavailable: "اسحب من أعلى الشاشة، ثم حرّر الأزرار، وأضف «اسأل أثر»" } as const;
const ANDROID: Way[] = [
  { name: "زر «اسأل أثر»", how: "في الإعدادات السريعة، أعلى الشاشة.", add: async () => { const said = TILE[await addTile()]; if (said) toast(said, { duration: 5_000 }); } },
  { name: "«صلواتي اليوم»", how: "على الشاشة الرئيسية: سجّل كل صلاة بلمسة، من غير فتح أثر.", add: async () => { if (!(await addWidget())) toast("اضغط مطوّلًا على الشاشة الرئيسية، ثم «الأدوات»، واختر «صلواتي اليوم»", { duration: 6_000 }); } },
  { name: "رسالة وصلتك، أو صورة منها", how: "شاركها من أي تطبيق، واختر «تحقّق في أثر»." },
  { name: "كلام على الشاشة", how: "حدّده في أي تطبيق، ثم اختر «تحقّق في أثر»." },
  { name: "أيقونة أثر", how: "اضغط عليها مطوّلًا، ثم «اسأل أثر»." },
];
const IPHONE: Way[] = [
  { name: "سيري", how: "قل: «اسأل أثر»، أو «سجّل صلاة العصر في أثر»." },
  { name: "مركز التحكم وشاشة القفل", how: "أضف زر «اسأل أثر» إلى أيّهما." },
  { name: "رسالة وصلتك، أو صورة منها", how: "شاركها من أي تطبيق، واختر «أثر»." },
];

export function Anywhere() {
  if (!Capacitor.isNativePlatform()) return null;
  return (
    <>
      <h3 className="a2-label mt-6">من أي مكان</h3>
      <p className="a2-note">لا تحتاج أن تفتح أثر لتسأله، أو لتسجّل صلاتك.</p>
      <ul className="mt-1">
        {(Capacitor.getPlatform() === "ios" ? IPHONE : ANDROID).map(({ name, how, add }) => (
          <li key={name} className="a2-row flex items-center gap-3">
            <span className="min-w-0 flex-1"><strong className="a2-words block font-semibold">{name}</strong><span className="a2-note block">{how}</span></span>
            {add ? <button type="button" className="a2-chip is-gold min-h-11! shrink-0" onClick={() => void add()} aria-label={`أضف ${name}`}>أضفه</button> : null}
          </li>
        ))}
      </ul>
    </>
  );
}
