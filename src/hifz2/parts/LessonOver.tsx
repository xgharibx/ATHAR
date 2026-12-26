/** The end of a lesson: what is yours now, what needed the most, and when it comes back. */
import * as React from "react";
import { Capacitor } from "@capacitor/core";
import { toast } from "react-hot-toast";
import { Switch } from "@/components/ui/Switch";
import { goBack } from "@/lib/backStack";
import { arDigits } from "@/quran2/data/arabic";
import type { LessonEnd } from "../lesson/lesson";
import type { LessonPlan } from "../lesson/load";
import type { Path } from "../lesson/path";
import sayings from "../lesson/sayings.json";
import { syncBack } from "../ring";
import { countPieces, howLong } from "../say";
import { setSettings, useSettings } from "../settings";
import { comesBack } from "../tend/back";
import { useTend } from "../tend/useTend";
import { spans } from "../tend/wird";
import type { Quran } from "../words";
import { AyahLines } from "./AyahLines";
import { Fives } from "./Fives";
import { Top } from "./Top";

/** An ayah is said to have needed more when it was said again so often. */
const OFTEN = 2;

export function LessonOver({ quran, plan, path, end, name, onNext }: { quran: Quran; plan: LessonPlan; path: Path; end: LessonEnd; name: string; onNext: () => void }) {
  const { q } = quran;
  const settings = useSettings();
  const tend = useTend(quran);
  const { pieces, to } = plan;
  const more = to < pieces.length;
  const hard = [...end.again].filter(([, n]) => n >= OFTEN).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([i]) => pieces[i]!.ayah);
  const back = tend.data?.back;
  const last = pieces[to - 1]!;
  const opened = !end.whole;
  const remind = async (on: boolean) => {
    setSettings({ back: on });
    if (!tend.data) return;
    if (!(await syncBack(quran, tend.data, on)) && on) {
      setSettings({ back: false });
      toast.error("الهاتف لا يسمح بالتذكير. اسمح به من إعداداته.");
    }
  };
  return (
    <main className="hz">
      <Top title="خمسًا خمسًا"><span className="hz-much">{name}</span></Top>
      <div className="hz-scroll">
        <Fives quran={quran} path={path} five={path.fives.length - 1} learned={end.learned} task={null} />
        <section className="hz-card hz-clean" role="status">
          <b>{more ? "أتممت نصيب اليوم" : "تمّ درسك"}</b>
          <span>
            {more ? `حفظت من الآية ${arDigits(q.ref(last.from)[1])} ${countPieces(last.part)} من ${arDigits(last.parts)}، في ${howLong(end.ms)}. ونكمل من حيث وقفنا.`
              : opened ? `في ${howLong(end.ms)}. وما فُتح عليك فيه آخر الدرس يعود إليك غدًا درسًا.`
              : `${name} من حفظك، في ${howLong(end.ms)}. تقبّل الله منك.`}
          </span>
        </section>
        {back && !more ? (
          <section className="hz-card hz-set">
            <div className="hz-head"><b>يعود إليك</b></div>
            <p className="hz-line">{comesBack(back.next)}. في كل مرة دقيقة من حفظك، وبها يثبت.</p>
            {Capacitor.isNativePlatform() && back.next.length ? (
              <div className="hz-setting">
                <span><b>ذكّرني به</b><small>في وقته، ولا يأتيك إن تلوته قبله.</small></span>
                <Switch checked={settings.back} onCheckedChange={(on) => void remind(on)} aria-label="ذكّرني بعودة الدرس" />
              </div>
            ) : null}
          </section>
        ) : null}
        {hard.length ? (
          <section className="hz-card hz-set">
            <div className="hz-head"><b>أكثر ما احتاج إعادة</b></div>
            <AyahLines quran={quran} list={spans([...new Set(hard)].sort((a, b) => a - b))} />
          </section>
        ) : null}
        <section className="hz-card hz-hadith">
          <p>«{sayings.taken.text}»</p>
          <small>ابن مسعود لزِرّ بن حُبيش، كلما أخذ عنه آية. {sayings.taken.book}، ص {arDigits(sayings.taken.page)}</small>
        </section>
        <button type="button" className="hz-btn is-wide" onClick={goBack}>تمّ</button>
        {more ? <button type="button" className="hz-btn is-wide is-quiet" onClick={onNext}>نكمل الآن</button> : null}
      </div>
    </main>
  );
}
