/** Some ayahs as they are written, one under the other, each with its number: to look at before they are said. */
import { arDigits } from "@/quran2/data/arabic";
import { ayahText } from "@/quran2/data/text";
import { listed, type Span } from "../tend/wird";
import { surahName, type Quran } from "../words";

export function AyahLines({ quran, list }: { quran: Quran; list: Span[] }) {
  const { q, text } = quran;
  const ids = listed(list);
  const places = ids.map((id) => q.ref(q.ayahAt[id]!));
  const many = places.some(([s]) => s !== places[0]![0]);
  return (
    <div className="hz-lesson">
      {ids.map((id, i) => {
        const [s, a] = places[i]!;
        return (
          <div key={id}>
            {many && s !== places[i - 1]?.[0] ? <h3>سورة {surahName(s)}</h3> : null}
            <p className="hz-q">{ayahText(text.surahs[s - 1]!.ayahs[a - 1]!)} <small>﴿{arDigits(a)}﴾</small></p>
          </div>
        );
      })}
    </div>
  );
}
