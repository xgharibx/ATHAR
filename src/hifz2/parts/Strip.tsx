/** The five words that «الحفظ والتسميع» stands on, each leading to its place. */
const WORDS = [
  { to: "lesson", name: "تلقٍّ", what: "تسمع وتردّد" },
  { to: "recite", name: "عَرْض", what: "تتلو ويُسمع" },
  { to: "light", name: "تعاهُد", what: "يعود إليك" },
  { to: "pray", name: "قيام", what: "تصلي به" },
  { to: "arda", name: "عَرْضة", what: "في رمضان" },
] as const;
export type Place = (typeof WORDS)[number]["to"];

export function Strip({ onGo }: { onGo: (to: Place) => void }) {
  return (
    <nav className="hz-card hz-strip" aria-label="أقسام الحفظ والتسميع">
      {WORDS.map((w) => (
        <button key={w.to} type="button" onClick={() => onGo(w.to)}><b>{w.name}</b><small>{w.what}</small></button>
      ))}
    </nav>
  );
}
