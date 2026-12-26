/** «الحفظ والتسميع» on the Quran's home: what it is, seen; the day's wird; one button to begin; and a door to each of its seven places. */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Mic } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { enter } from "@/hifz2/enter";
import { fromPhone } from "@/hifz2/fromPhone";
import { reciteAddress } from "@/hifz2/plan";
import { countForks, countPages } from "@/hifz2/say";
import { useSettings } from "@/hifz2/settings";
import { useWirdToday } from "@/hifz2/wirdToday";
import type { Q2Meta } from "../data/meta";
import type { Q2Text } from "../data/text";
import { useQ2Store } from "../store";
import { LivingPage } from "./LivingPage";
import { FiveByFive, Forks, InPocket, Light, Nights, OwnVoice, Praying, ToSheikh } from "./pictures";

const HOME = "/quran/hifz";

export function HifzPanel({ meta, text, open }: { meta: Q2Meta; text: Q2Text | undefined; /** The page that is open above. */ open: number }) {
  const navigate = useNavigate();
  const wird = useWirdToday();
  const { way } = useSettings();
  const glance = useQuery({ queryKey: ["hifz2", "glance"], queryFn: () => import("@/hifz2/glance").then((m) => m.loadGlance()), ...fromPhone }).data;
  // Whoever comes from the section before has their pages there until they open this one.
  const before = useQ2Store((s) => Object.keys(s.hifz).length);
  const pages = Math.round(wird?.pages ?? before);
  const { waiting = 0, answered = 0 } = glance?.letters ?? {};

  const doors: Array<{ to: string; title: string; line: string; picture: React.ReactNode }> = [
    { to: `${HOME}/pocket`, title: "في جيبك", line: Capacitor.getPlatform() === "android" ? "سمّع والهاتف مقفل" : "سمّع بأذنك وحدها", picture: <InPocket /> },
    { to: `${HOME}/lesson`, title: "خمسًا خمسًا", line: "احفظ مع المعلّم", picture: <FiveByFive /> },
    { to: `${HOME}/forks`, title: "المفترقات", line: glance?.forks.length ? `${countForks(glance.forks.length)} على خريطتك` : "ما يشتبه عليك، في خريطة", picture: <Forks forks={glance?.forks ?? []} meta={meta} /> },
    { to: `${HOME}/mine`, title: "مصحفي بصوتي", line: glance?.mine.pages ? `صوتك في ${countPages(glance.mine.pages)}` : "أحسن تلاوتك، صفحةً صفحة", picture: <OwnVoice shape={glance?.mine.shape ?? null} /> },
    { to: `${HOME}/light`, title: "نور محفوظك", line: pages ? `تحفظ ${countPages(pages)}` : "ما تحفظ، وما يخفت", picture: <Light held={glance?.held ?? []} meta={meta} /> },
    { to: `${HOME}/pray`, title: "ما تصلي به", line: "وِردك في صلواتك", picture: <Praying /> },
    { to: `${HOME}?open=sheikh`, title: "شيخك يسمعك", line: waiting ? "تلاوتك عنده" : answered ? "وصلك ردّه" : "قريبًا كان أو بعيدًا", picture: <ToSheikh /> },
    { to: `${HOME}/arda`, title: "عَرْضة رمضان", line: "القرآن في لياليه", picture: <Nights /> },
  ];

  return (
    <section className="qh-hifz" aria-labelledby="qh-hifz">
      <div className="q2-card qh-panel">
        <div className="qh-panel-head">
          <h2 id="qh-hifz">الحفظ والتسميع</h2>
          <span className="q2-badge">جديد</span>
        </div>
        <p>اتلُ من حفظك، فتعود الكلمات إلى صفحتها كلما قلتها. وينبّهك أثر كما ينبّهك شيخك.</p>
        <LivingPage meta={meta} text={text} not={open} />
        <button type="button" className="q2-btn q2-press qh-begin" onClick={() => (way === "silent" ? navigate(HOME) : enter(navigate, reciteAddress(way)))}>
          <Mic size={21} aria-hidden="true" /> ابدأ التلاوة
        </button>
        <button type="button" className="qh-wird q2-press" onClick={() => navigate(HOME)}>
          {wird?.state === "done" ? <Check size={18} aria-hidden="true" /> : null}
          <span>
            <b>{wird?.state === "waits" ? "وِردك اليوم" : wird?.state === "done" ? "وِرد اليوم" : "وِرد يومي يعيد إليك محفوظك"}</b>
            <small>{!wird && before ? `عندي ما تحفظه: ${countPages(before)}. كم دقيقة في يومك؟` : wird?.state === "open" ? "كم دقيقة في يومك؟" : wird?.state === "waits" ? `${wird.short}${wird.from ? `، من ${wird.from}` : ""}` : wird?.state === "done" ? "تمّ، بارك الله لك فيه" : wird?.state === "away" ? "لا شيء مطلوب الآن" : "قل ما تحفظه، وكم دقيقة في يومك"}</small>
          </span>
          <ArrowLeft size={17} aria-hidden="true" />
        </button>
      </div>
      <div className="qh-doors">
        {doors.map((d) => (
          <button key={d.to} type="button" className="q2-card q2-press" onClick={() => navigate(d.to)}>
            {d.picture}
            <b>{d.title}</b>
            <small>{d.line}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
