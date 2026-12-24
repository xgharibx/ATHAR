/**
 * Where help is for someone in danger, where their phone is. These numbers are
 * the app's, never the AI's: a model may remember one wrongly, and here a wrong
 * number is worse than none, so the server lets it write no number at all
 * (weigh.ts). Nothing is sent to find them: the phone's own time zone names the
 * country. Where the sources differ, or none was found, the country is not here,
 * and the person is told «رقم الطوارئ في بلدك».
 *
 * Read on 24 December 2026, each in the source named beside it. A crisis line may
 * not answer at every hour, so the emergency number always stands first.
 */
export type Helpline = { number: string; name: string };

const ambulance = (number: string): Helpline => ({ number, name: "الإسعاف" }), police = (number: string, name = "الشرطة"): Helpline => ({ number, name });
const emergency = (number: string): Helpline => ({ number, name: "الطوارئ" }), support = (number: string, name = "خط الدعم النفسي"): Helpline => ({ number, name });

const LINES: Record<string, Helpline[]> = {
  // هيئة الإسعاف المصرية؛ النجدة؛ الأمانة العامة للصحة النفسية، وزارة الصحة والسكان (على مدار الساعة)
  EG: [ambulance("123"), police("122", "النجدة"), support("16328")],
  // هيئة الهلال الأحمر السعودي؛ المركز الوطني لتعزيز الصحة النفسية (ncmh.org.sa)
  SA: [ambulance("997"), support("920033360")],
  // u.ae, handling emergencies; Mental Support Line 800 HOPE (emiratesfoundation.ae)
  AE: [ambulance("998"), police("999"), support("8004673")],
  KW: [emergency("112")], // e.gov.kw
  QA: [emergency("999")],
  BH: [emergency("999")],
  OM: [emergency("9999")],
  JO: [emergency("911")], // jordan.gov.jo, مديرية الأمن العام
  PS: [ambulance("101"), police("100")], // the Swedish foreign ministry's page for Palestine
  LB: [ambulance("140"), support("1564", "خط الحياة للدعم النفسي")], // الصليب الأحمر اللبناني (ifrc.org)؛ وزارة الصحة العامة (moph.gov.lb)
  IQ: [emergency("911")], // help.unhcr.org/iraq
  MA: [{ number: "15", name: "الوقاية المدنية" }, police("19")], // Fondation Mohammed V, Marhaba 2026
  DZ: [{ number: "14", name: "الحماية المدنية" }, police("1548")], // travel.gc.ca; TSA
  TN: [ambulance("190"), police("197", "شرطة النجدة")], // diplomatie.gouv.fr; gov.uk
  TR: [emergency("112")],
  // One pair for both.
  US: [emergency("911"), support("988")],
  GB: [emergency("999"), support("116123")],
  IE: [emergency("112"), support("116123")],
  FR: [emergency("112"), support("3114")],
  DE: [emergency("112"), support("08001110111")],
  AU: [emergency("000"), support("131114")],
  // One number for every country of the European Union (european-union.europa.eu).
  EU: [emergency("112")],
};
const ZONES: Record<string, string> = {
  "Africa/Cairo": "EG", "Asia/Riyadh": "SA", "Asia/Dubai": "AE", "Asia/Kuwait": "KW", "Asia/Qatar": "QA", "Asia/Bahrain": "BH", "Asia/Muscat": "OM", "Asia/Amman": "JO",
  "Asia/Gaza": "PS", "Asia/Hebron": "PS", "Asia/Beirut": "LB", "Asia/Baghdad": "IQ", "Africa/Casablanca": "MA", "Africa/Algiers": "DZ", "Africa/Tunis": "TN",
  "Europe/Istanbul": "TR", "Asia/Istanbul": "TR", "Europe/London": "GB", "Europe/Dublin": "IE", "Europe/Paris": "FR", "Europe/Berlin": "DE",
};
for (const city of ["New_York", "Detroit", "Chicago", "Denver", "Boise", "Phoenix", "Los_Angeles", "Anchorage", "Toronto", "Montreal", "Halifax", "Winnipeg", "Regina", "Edmonton", "Vancouver", "St_Johns", "Moncton"]) ZONES[`America/${city}`] = "US";
for (const city of ["Vienna", "Brussels", "Sofia", "Zagreb", "Prague", "Copenhagen", "Tallinn", "Helsinki", "Athens", "Budapest", "Rome", "Riga", "Vilnius", "Luxembourg", "Malta", "Amsterdam", "Warsaw", "Lisbon", "Bucharest", "Bratislava", "Ljubljana", "Madrid", "Stockholm"]) ZONES[`Europe/${city}`] = "EU";
const zoneHere = (): string => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""; } catch { return ""; } };

/** The numbers for help where the phone is now; none when they are not known. */
export function helplinesHere(zone = zoneHere()): Helpline[] {
  return LINES[ZONES[zone] ?? (/^America\/(?:Indiana|Kentucky|North_Dakota)\//.test(zone) || zone === "Pacific/Honolulu" ? "US" : zone.startsWith("Australia/") ? "AU" : "")] ?? [];
}
