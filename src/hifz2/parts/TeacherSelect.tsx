/** Whose voice teaches the lesson (lesson/teachers.ts). */
import { Select } from "@/components/ui/Pickers";
import { TEACHERS } from "../lesson/teachers";
import { setSettings, useSettings } from "../settings";

export function TeacherSelect() {
  const { teacher } = useSettings();
  return (
    <div className="hz-teacher">
      <b>المعلّم</b>
      <Select className="q2-input" title="المعلّم" aria-label="من يعلّمك الدرس" value={teacher} onChange={(e) => setSettings({ teacher: Number(e.target.value) })}>
        {TEACHERS.map((r) => <option key={r.id} value={r.id}>{r.name}، {r.style}</option>)}
      </Select>
    </div>
  );
}
