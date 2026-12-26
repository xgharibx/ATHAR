/** Two ways to one's sheikh: he sits here and is given the phone, or he is far away and the recitation goes to him. */
import { ArrowLeft, Mic, Send, Smartphone } from "lucide-react";
import { Sheet } from "./Sheet";

export function SheikhSheet({ open, mine, onClose, onBeside, onMine, onRecite }: {
  open: boolean;
  /** Pages in which their voice is kept: one of them may be sent as it is. */
  mine: number;
  onClose: () => void;
  onBeside: () => void;
  onMine: () => void;
  onRecite: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} label="اعرض على شيخك">
      <div className="hz-part">
        <h2>شيخك يسمعك</h2>
        <div className="hz-card hz-rows">
          <button type="button" className="hz-row" onClick={onBeside}>
            <Smartphone size={20} aria-hidden="true" />
            <span><b>هو بجانبك</b><small>أعطِه الهاتف: يسمعك، ويعلّم على ما أخطأت</small></span>
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <button type="button" className="hz-row" onClick={onRecite}>
            <Mic size={20} aria-hidden="true" />
            <span><b>هو بعيد: اتلُ الآن</b><small>ثم «أرسلها إلى شيخك» من محضر تلاوتك</small></span>
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          {mine ? (
            <button type="button" className="hz-row" onClick={onMine}>
              <Send size={20} aria-hidden="true" />
              <span><b>هو بعيد: أرسل صفحة بصوتك</b><small>من «مصحفي بصوتي»</small></span>
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <p className="hz-dim">تصله تلاوتك ورابط صفحتها. يفتحه في أي متصفح، ويلمس الكلمة ليعلّم عليها، ويعود إليك ما كتب. ولا يحتاج إلى تطبيق ولا حساب.</p>
      </div>
    </Sheet>
  );
}
