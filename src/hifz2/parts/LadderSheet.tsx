/** «كيف أنبّهك؟»: the four steps, how strict to be, and whose voice helps. */
import { Select } from "@/components/ui/Pickers";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Switch } from "@/components/ui/Switch";
import { Q2_RECITERS } from "@/quran2/data/timings";
import { setSettings, useSettings } from "../settings";
import type { Level } from "../sheikh";
import { GivenSign, KnockSign, WaitSign } from "./icons";
import { Sheet } from "./Sheet";

const LEVELS: Array<{ value: Level; label: string }> = [
  { value: "gentle", label: "ليّن" },
  { value: "sheikh", label: "كالشيخ" },
  { value: "contest", label: "كالمسابقة" },
];
const WHAT: Record<Level, string> = {
  gentle: "أصبر عليك أكثر، وأنبّهك على كلمة فاتتك أو أُبدلت.",
  sheikh: "أنبّهك على كلمة فاتتك أو أُبدلت، وعلى حرف تغيّر.",
  contest: "أنبّهك على ذلك كله، وعلى حركة تغيّرت في وسط الكلمة.",
};

export function LadderSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useSettings();
  const steps = [
    { Sign: WaitSign, title: "سكتَّ", line: "أنتظر قدر نَفَسك أنت، لا وقتًا ثابتًا." },
    { Sign: KnockSign, title: "تنبيه", line: "نقرة خافتة، بلا كلام." },
    { Sign: KnockSign, title: "تنبيه ثانٍ", line: settings.voice ? "يعيد القارئ آخر ثلاث كلمات قلتها، لتلتقط الخيط." : "نقرتان، لتعيد آخر ما قلت." },
    { Sign: GivenSign, title: "فتح", line: settings.voice ? "الكلمة التالية بصوت القارئ، ثم تمضي وحدك." : "تظهر الكلمة التالية على الصفحة، ثم تمضي وحدك." },
  ];
  return (
    <Sheet open={open} onClose={onClose} label="كيف أنبّهك؟">
      <div className="hz-ladder">
        <h2>كيف أنبّهك؟</h2>
        <ol>
          {steps.map(({ Sign, title, line }, i) => (
            <li key={title} className={i === 3 ? "is-last" : ""}>
              <span className="hz-step"><Sign size={20} /></span>
              <span><b>{title}</b><small>{line}</small></span>
            </li>
          ))}
        </ol>
        <p className="hz-dim">من صحّح نفسه قبل التنبيه فلا شيء عليه. وما لم أسمعه جيدًا لا أحسبه خطأ.</p>
        <SegmentedControl label="كيف أكون معك؟" value={settings.level} options={LEVELS} onChange={(level) => setSettings({ level })} />
        <p className="hz-dim">{WHAT[settings.level]}</p>
        <div className="hz-setting">
          <span><b>أعنّي بصوت القارئ</b><small>وإلا فبالنقر، وعلى الصفحة وحدها.</small></span>
          <Switch checked={settings.voice} onCheckedChange={(voice) => setSettings({ voice })} aria-label="أعنّي بصوت القارئ" />
        </div>
        {settings.voice ? (
          <Select className="q2-input" title="القارئ" aria-label="القارئ الذي يعينك" value={settings.reciter} onChange={(e) => setSettings({ reciter: Number(e.target.value) })}>
            {Q2_RECITERS.map((r) => <option key={r.id} value={r.id}>{r.name}، {r.style}</option>)}
          </Select>
        ) : null}
      </div>
    </Sheet>
  );
}
