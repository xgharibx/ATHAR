/** «عَرْضة رمضان» in a line, for the first page: from two months before it. */
import { countDays, nightName } from "../say";
import { spansName } from "../tend/names";
import type { Tend } from "../tend/useTend";
import type { Quran } from "../words";

const BEFORE = 60;

export function ramadanLine(quran: Quran, tend: Tend, yes: boolean): string | null {
  const { month, now } = tend.ramadan;
  if (!now) {
    // Its first night is the evening before the first day.
    const days = month.first - 1 - tend.today;
    return days > BEFORE ? null : `بقي ${countDays(days)}${yes ? "، وكل ليلة لها نصيبها" : ". اعرض فيه محفوظك كله على من يسمعك"}`;
  }
  if (!tend.arda || !yes) return "اعرض فيه محفوظك كله، على من يسمعك";
  const night = nightName(Math.min(tend.arda.tonight, month.days));
  if (tend.arda.left <= 0) return "تمّت عَرْضتك، والحمد لله";
  return tend.arda.next.length ? `${night}: ${spansName(quran, tend.arda.next)}` : `${night}: تمّت`;
}
