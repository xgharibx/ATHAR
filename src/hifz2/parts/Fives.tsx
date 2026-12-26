/** «خمسًا خمسًا»: the ayahs of the five being learned, and how far it has come. Of a long ayah, its parts. */
import { arDigits } from "@/quran2/data/arabic";
import type { Path, Task } from "../lesson/path";
import type { Quran } from "../words";

export function Fives({ quran, path, five, learned, task }: { quran: Quran; path: Path; five: number; learned: number; /** None while an ayah has just been learned, and at the end. */ task: Task | null }) {
  const { q } = quran;
  const [a, b] = path.fives[five] ?? path.fives[0]!;
  const parts = path.pieces[a]!.parts > 1;
  const together = task !== null && (task.step === "join" || task.step === "all" || task.step === "whole");
  return (
    <div className="hz-fives">
      <ol aria-label={parts ? "مقاطع الآية" : "آيات الدرس"}>
        {path.pieces.slice(a, b).map((p, k) => {
          const i = a + k;
          const [, ayah] = q.ref(p.from);
          const on = task !== null && i <= task.piece && i >= task.since;
          const state = i < learned ? "حفظتها" : on ? "نحن فيها" : "بعدها";
          return (
            <li key={i} className={`${i < learned ? "is-ok" : ""}${on ? (together ? " is-with" : " is-on") : ""}`} aria-current={on && !together ? "step" : undefined}>
              <span aria-hidden="true">{arDigits(p.parts > 1 ? p.part : ayah)}</span>
              <span className="sr-only">{p.parts > 1 ? `الآية ${arDigits(ayah)}، المقطع ${arDigits(p.part)}` : `الآية ${arDigits(ayah)}`}، {state}</span>
            </li>
          );
        })}
      </ol>
      {path.fives.length > 1 ? <small>الخمسة {arDigits(five + 1)} من {arDigits(path.fives.length)}</small> : null}
    </div>
  );
}
