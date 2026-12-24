/**
 * One bar only: Athar's buttons stand in the app's own top bar, in place of its
 * search and theme, as the Quran's do. «أفق»'s bar has its own way back.
 */
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ArrowRight, History, SquarePen } from "lucide-react";
import { useTopbarSlot } from "@/hooks/useTopbarSlot";
import { useNoorStore } from "@/store/noorStore";

export function AskBar({ talking, onNew, onTalks }: { talking: boolean; onNew: () => void; onTalks: () => void }) {
  const navigate = useNavigate(), ufuq = useNoorStore((s) => s.prefs.designMode === "ufuq");
  const toolsSlot = useTopbarSlot("tools"), startSlot = useTopbarSlot("start");
  const button = ufuq ? "u-icon-btn" : "a2-top-btn", size = ufuq ? 19 : 18;
  const tools = (
    <div className="a2-top-tools">
      {talking ? <button type="button" className={button} onClick={onNew} aria-label="سؤال جديد"><SquarePen size={size} aria-hidden="true" /></button> : null}
      <button type="button" className={button} onClick={onTalks} aria-label="محادثاتك السابقة"><History size={size} aria-hidden="true" /></button>
    </div>
  );
  const back = ufuq ? null : <button type="button" className="a2-top-btn a2-top-back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))} aria-label="رجوع"><ArrowRight size={size} aria-hidden="true" /></button>;
  return (
    <>
      {back && startSlot ? createPortal(back, startSlot) : back}
      {toolsSlot ? createPortal(tools, toolsSlot) : tools}
    </>
  );
}
