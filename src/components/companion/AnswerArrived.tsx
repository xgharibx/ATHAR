/**
 * An answer that came while the person was elsewhere in the app. It knows
 * nothing of «اسأل أثر» but the name of its news, so the app that carries it
 * loads none of its mind.
 */
import * as React from "react";
import { Fingerprint } from "lucide-react";
import toast from "react-hot-toast";
import { useLocation, useNavigate } from "react-router-dom";
import { type Answered, ANSWERED, talkAt, UNDER } from "@/athar2/arrived";

export function AnswerArrived() {
  const navigate = useNavigate(), { pathname, search } = useLocation(), at = React.useRef<"empty" | "talk" | "elsewhere">("elsewhere");
  React.useLayoutEffect(() => { at.current = pathname !== "/ask" ? "elsewhere" : /[?&]talk=/.test(search) ? "talk" : "empty"; });
  React.useEffect(() => {
    const heard = (e: Event) => {
      // The empty page of «اسأل أثر» shows it by itself; one who reads another talk is told.
      if (at.current === "empty") return;
      const { id, title, whole } = (e as CustomEvent<Answered>).detail;
      toast((t) => (
        <button type="button" dir="rtl" className="flex min-h-11 items-center gap-3 text-start" onClick={() => { toast.dismiss(t.id); if (at.current === "elsewhere") navigate("/ask"); navigate(talkAt(id), { state: UNDER, replace: at.current === "talk" }); }}>
          <Fingerprint className="h-6 w-6 shrink-0" aria-hidden="true" />
          <span className="min-w-0"><strong className="block">{whole ? "وصل جواب أثر" : "انقطع جواب أثر"}</strong><span className="line-clamp-1 opacity-80">{title}</span></span>
          <span className="shrink-0 font-bold underline underline-offset-4">افتحه</span>
        </button>
      ), { id: `athar-answer-${id}`, duration: 9_000 });
    };
    window.addEventListener(ANSWERED, heard);
    return () => window.removeEventListener(ANSWERED, heard);
  }, [navigate]);
  return null;
}
