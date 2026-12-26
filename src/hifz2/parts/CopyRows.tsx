/** «خذ نسخة» و«استعد نسخة»: the person's voice as a file they keep, and back from it. A large mushaf is several files, each handed over by a touch of its own. */
import * as React from "react";
import { toast } from "react-hot-toast";
import { shareFileBlob } from "@/lib/shareTargets";
import { arDigits } from "@/quran2/data/arabic";
import { makeCopy, partsOf, takeCopy } from "../mine/copy";
import { getTakes } from "../mine/store";
import { countPages } from "../say";
import type { Quran } from "../words";

export function CopyRows({ quran, some }: { quran: Quran; some: boolean }) {
  const [busy, setBusy] = React.useState<"make" | "take" | null>(null);
  /** The copy that is being handed over: its files, one after the other, and the one that waits to be taken. */
  const copy = React.useRef<{ files: AsyncGenerator<File>; file: File | null; n: number; of: number } | null>(null);
  const [next, setNext] = React.useState<{ n: number; of: number } | null>(null);
  const pick = React.useRef<HTMLInputElement>(null);

  const make = async () => {
    setBusy("make");
    try {
      const c = (copy.current ??= { files: makeCopy(quran.q), file: null, n: 1, of: partsOf(await getTakes()) });
      c.file ??= ((await c.files.next()).value as File | undefined) ?? null;
      const how = c.file && (await shareFileBlob(c.file, { filename: c.file.name, title: "نسخة من مصحفي بصوتي" }));
      if (how === "failed") throw new Error("not shared");
      // Closed without taking it: of several files the same one is offered again; one alone is made anew.
      if (how !== "cancelled") {
        c.file = null;
        c.n++;
      }
      if (c.n > c.of || c.of === 1) copy.current = null;
      setNext(copy.current && { n: c.n, of: c.of });
    } catch {
      copy.current = null;
      setNext(null);
      toast.error("تعذّرت النسخة. أعد المحاولة.");
    }
    setBusy(null);
  };
  const take = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy("take");
    let pages = 0;
    let known = 0;
    try {
      for (const f of Array.from(files)) {
        const n = await takeCopy(quran.q, quran.pages, f);
        if (n !== null) known++;
        pages += n ?? 0;
      }
      if (!known) toast.error("ليس هذا ملف نسخة من مصحفك في أثر.");
      else toast.success(pages ? `عادت ${countPages(pages)} إلى مصحفك.` : "كل ما فيها في مصحفك.");
    } catch {
      toast.error("تعذّر الاستعادة. تأكد من المتسع في هاتفك.");
    }
    if (pick.current) pick.current.value = "";
    setBusy(null);
  };
  return (
    <>
      {some ? (
        <button type="button" className="hz-row" disabled={busy !== null} onClick={() => void make()}>
          <span>
            <b>{busy === "make" ? "أجهّز النسخة…" : next ? `الملف التالي: ${arDigits(next.n)} من ${arDigits(next.of)}` : "خذ نسخة"}</b>
            <small>ملف تحفظه حيث تشاء، فلا يضيع صوتك إن ضاع هاتفك</small>
          </span>
        </button>
      ) : null}
      <button type="button" className="hz-row" disabled={busy !== null} onClick={() => pick.current?.click()}>
        <span><b>{busy === "take" ? "أستعيدها…" : "استعد نسخة"}</b><small>من هاتف آخر، أو من ملف حفظته</small></span>
      </button>
      <input ref={pick} type="file" accept=".zip,application/zip" multiple hidden onChange={(e) => void take(e.target.files)} />
    </>
  );
}
