/**
 * «أرسلها إلى شيخك»: the recitation leaves the phone in the person's own messenger, as a video of the page with each word
 * lit as they say it, and under it the link on which he marks. Nothing of it passes through Athar.
 */
import * as React from "react";
import { toast } from "react-hot-toast";
import { Send } from "lucide-react";
import { shareFileBlob, shareText } from "@/lib/shareTargets";
import { arDigits } from "@/quran2/data/arabic";
import { keepLetter } from "../db";
import { canFilm, film } from "../letter/film";
import { LONGEST, type Letter } from "../letter/post";
import { letterText } from "../letter/tell";
import { timesOf, type What } from "../letter/what";
import { soundFile } from "../mine/speak";
import { getSettings, setSettings, useSettings } from "../settings";
import { rangeName, type Quran } from "../words";
import { Sheet } from "./Sheet";

export function SendSheet({ open, onClose, quran, what }: { open: boolean; onClose: () => void; quran: Quran; what: What | null }) {
  return (
    <Sheet open={open} onClose={onClose} label="أرسلها إلى شيخك">
      {open && what ? <Inside quran={quran} what={what} /> : null}
    </Sheet>
  );
}

type Ready = { file: File; times: number[]; picture: boolean };

function Inside({ quran, what }: { quran: Quran; what: What }) {
  const { q, meta } = quran;
  const { names } = useSettings();
  const put = (patch: Partial<typeof names>) => setSettings({ names: { ...getSettings().names, ...patch } });
  const name = rangeName(q, meta, what.from, what.to);
  const [part, setPart] = React.useState(0);
  const [ready, setReady] = React.useState<Ready | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [sent, setSent] = React.useState<Letter | null>(null);
  const [busy, setBusy] = React.useState(false);
  // It is made while the names are being written.
  React.useEffect(() => {
    let here = true;
    void (async () => {
      const s = await what.sound();
      if (!s) throw new Error("no sound");
      const plain = name.replace(/[^\p{L}\p{N} –-]/gu, "");
      // Whoever has closed the sheet waits for nothing: the work stops with the next step.
      const step = (x: number) => {
        if (!here) throw new Error("left");
        setPart(x);
      };
      const picture = (await canFilm()) ? await film(quran, s, [what.from, what.to], name, plain, step).catch(() => null) : null;
      if (!here) return;
      const file = picture ?? (await soundFile(s, plain));
      if (here) setReady({ file, times: timesOf(s, what.from, what.to), picture: picture !== null });
    })().catch(() => here && setFailed(true));
    return () => void (here = false);
  }, [quran, what, name]);

  const letter = (): Letter => ({ id: sent?.id ?? Date.now(), from: what.from, to: what.to, name: names.me.trim(), sheikh: names.sheikh.trim(), raw: what.raw, noticed: what.noticed, times: ready?.times ?? null });
  const remember = async (l: Letter) => {
    setSent(l);
    await keepLetter({ id: l.id, from: l.from, to: l.to, sheikh: l.sheikh, takes: what.takes, ...(what.record ? { record: what.record } : {}) }).catch(() => undefined);
  };
  const send = async () => {
    if (!ready) return;
    setBusy(true);
    const l = letter();
    const how = await shareFileBlob(ready.file, { filename: ready.file.name, title: name, text: letterText(l, name) });
    setBusy(false);
    if (how === "failed") return void toast.error("تعذّر الإرسال. أعد المحاولة.");
    if (how !== "cancelled") await remember(l);
  };
  const link = async () => {
    const l = letter();
    // Without the app's own invitation: a sheikh is sent a recitation, and nothing else.
    const how = await shareText(letterText(l, name), name, false);
    if (how === "failed") return void toast.error("تعذّر الإرسال. أعد المحاولة.");
    if (how === "downloaded") toast.success("نُسخت الرسالة، ومعها الرابط. الصقها لشيخك.");
    await remember(l);
  };
  return (
    <div className="hz-send">
      <h2>أرسلها إلى شيخك</h2>
      <p className="hz-line"><b>{name}</b>{what.raw ? "، كما تلوتَها." : "، كما هي في مصحفك."} تصله في مقطع، ومعه رابط يعلّم فيه على ما تخطئ فيه. لا يحتاج إلى تطبيق ولا حساب.</p>
      <div className="hz-two">
        <label>اسمك<input className="hz-input" type="text" maxLength={LONGEST.name} value={names.me} placeholder="كما يعرفك" onChange={(e) => put({ me: e.target.value })} /></label>
        <label>اسم شيخك<input className="hz-input" type="text" maxLength={LONGEST.name} value={names.sheikh} placeholder="إن أحببت" onChange={(e) => put({ sheikh: e.target.value })} /></label>
      </div>
      {failed ? <p className="hz-line" role="alert">تعذّر تجهيز الصوت. أعد التلاوة، ثم أرسلها.</p> : (
        <button type="button" className="hz-btn is-wide" disabled={!ready || busy} onClick={() => void send()}>
          {ready ? <><Send size={19} aria-hidden="true" /> {sent ? "أرسلها مرة أخرى" : "أرسلها"}</> : `أجهّزها… ${arDigits(Math.round(part * 100))}٪`}
        </button>
      )}
      {sent ? (
        <div className="hz-card hz-set">
          <p className="hz-line">إن لم يظهر الرابط تحت {ready?.picture ? "المقطع" : "الصوت"}، فأرسله وحده بعده.</p>
          <button type="button" className="hz-chip" onClick={() => void link()}>أرسل الرابط</button>
        </div>
      ) : null}
      <p className="hz-dim">تذهب من هاتفك إلى تطبيق المراسلة الذي تختاره، ولا يمرّ شيء منها بأثر. وحين يردّ شيخك، افتح الرابط الذي في ردّه.</p>
    </div>
  );
}
