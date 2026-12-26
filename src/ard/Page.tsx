/** What stands on the page: a letter to mark, an answer to take home, or a word that the link did not come whole. */
import * as React from "react";
import { read } from "@/hifz2/letter/post";
import { AnswerPage } from "./AnswerPage";
import { Brand, LetterPage } from "./Letter";
import { loadPassage, type Passage } from "./passage";

const dark = matchMedia("(prefers-color-scheme: dark)");
const usePalette = () => React.useSyncExternalStore((f) => (dark.addEventListener("change", f), () => dark.removeEventListener("change", f)), () => (dark.matches ? "night" : "paper"));
const useHash = () => React.useSyncExternalStore((f) => (window.addEventListener("hashchange", f), () => window.removeEventListener("hashchange", f)), () => location.hash.slice(1));

export function Page() {
  const palette = usePalette();
  const hash = useHash();
  const got = React.useMemo(() => read(hash), [hash]);
  const [passage, setPassage] = React.useState<{ of: string; p: Passage | null } | null>(null);
  const [again, setAgain] = React.useState(0);
  React.useEffect(() => {
    if (!got) return;
    let here = true;
    const x = "letter" in got ? got.letter : got.answer;
    void loadPassage(x.from, x.to, "letter" in got ? got.letter.times : null).then(
      (p) => here && setPassage({ of: hash, p }),
      () => here && setPassage({ of: hash, p: null }),
    );
    return () => void (here = false);
  }, [got, hash, again]);
  const ready = passage?.of === hash ? passage : null;
  return (
    <div className="q2 is-reading" data-palette={palette} data-tone="green" dir="rtl" lang="ar">
      {!got ? (
        <Note title="هذا الرابط ناقص">انقطع منه شيء في الطريق. اطلب ممن أرسله أن يرسله مرة أخرى، وافتحه من الرسالة نفسها.</Note>
      ) : !ready ? (
        <main className="hz"><div className="hz-none"><span className="q2-mwait" aria-label="تُفتح الصفحة" /></div></main>
      ) : !ready.p ? (
        <Note title="لم تصل الصفحة" action={<button type="button" className="hz-btn" onClick={() => setAgain((n) => n + 1)}>أعد المحاولة</button>}>تأكد من الاتصال بالإنترنت.</Note>
      ) : "letter" in got ? (
        <LetterPage key={hash} letter={got.letter} passage={ready.p} />
      ) : (
        <AnswerPage key={hash} answer={got.answer} passage={ready.p} />
      )}
    </div>
  );
}

function Note({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <main className="hz">
      <Brand />
      <div className="hz-none"><b>{title}</b><p>{children}</p>{action}</div>
    </main>
  );
}
