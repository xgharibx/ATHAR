/** The listener, before it is on the device: what it is, what it weighs, and the download. */
import * as React from "react";
import { Download } from "lucide-react";
import { arDigits } from "@/quran2/data/arabic";
import { earFilesHere, earMegabytes, installEar } from "../ear/install";

export function EarCard({ onReady }: { onReady: () => void }) {
  const [share, setShare] = React.useState<number | null>(null);
  const [failed, setFailed] = React.useState(false);
  const stop = React.useRef<AbortController | null>(null);
  const start = React.useCallback(async () => {
    const control = (stop.current = new AbortController());
    setFailed(false);
    setShare(0);
    try {
      await installEar(setShare, control.signal);
      // Full until the page takes the card away.
      setShare(1);
      onReady();
    } catch {
      if (!control.signal.aborted) setFailed(true);
      setShare(null);
    }
  }, [onReady]);
  React.useEffect(() => {
    let here = true;
    // Whoever has the tajweed engine has the listener's files too: they are only put in place.
    void earFilesHere().then((all) => all && here && !stop.current && void start());
    return () => {
      here = false;
      stop.current?.abort();
      stop.current = null;
    };
  }, [start]);
  return (
    <section className="hz-card hz-ear" id="hz-ear">
      <b>المستمع</b>
      <p>يُنزَّل مرة واحدة، ثم يسمعك بلا إنترنت، ولا يخرج صوتك من جهازك.</p>
      {share === null ? (
        <button type="button" className="hz-btn is-wide" onClick={() => void start()}>
          <Download size={19} aria-hidden="true" /> {failed ? "أعد المحاولة" : "نزّل المستمع"} ({arDigits(earMegabytes())} م.ب)
        </button>
      ) : (
        <div className="hz-progress" role="progressbar" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="تنزيل المستمع">
          <i style={{ transform: `scaleX(${share})` }} />
          <span>{arDigits(Math.round(share * 100))}٪</span>
        </div>
      )}
      {failed ? <p className="hz-dim" role="alert">لم يكتمل التنزيل. تأكد من الاتصال ومن سعة الجهاز.</p> : null}
    </section>
  );
}
