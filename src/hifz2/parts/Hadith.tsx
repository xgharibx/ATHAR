/** A hadith as it stands in the app's own books (hadith.json is cut out of them). */
import hadith from "../hadith.json";

export function Hadith({ of }: { of: keyof typeof hadith }) {
  const h = hadith[of];
  return (
    <section className="hz-card hz-hadith">
      <p>«{h.text}»</p>
      <small>{h.book}</small>
    </section>
  );
}
