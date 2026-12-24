/**
 * «بلّغ عن خطأ»: a reader's report about one answer from «اسأل أثر».
 *
 * It goes to the same private inbox as «صوتك يترك أثرًا»
 * (supabase/functions/athar-feedback), as a note about content. What is sent
 * is what the reader sees listed in the sheet: the answer, the question if
 * they leave it in, their note, and the app's version. No name, no account,
 * and nothing else of the conversation.
 */
import { Capacitor } from "@capacitor/core";
import { APP_VERSION } from "@/lib/appVersion";
import { extractSources, replyToPlainText } from "@/lib/companionEvidence";

export const FEEDBACK_ENDPOINT = "https://ojstudhmcypoqfnwugbf.supabase.co/functions/v1/athar-feedback";

export type ReportReason = "wrong" | "text" | "source" | "missing" | "harm" | "other";

export const REPORT_REASONS: ReadonlyArray<{ value: ReportReason; label: string }> = [
  { value: "wrong", label: "معلومة غير صحيحة" },
  { value: "text", label: "خطأ في آية أو حديث" },
  { value: "source", label: "المصدر لا يقول هذا" },
  { value: "missing", label: "لم يُجب عن سؤالي" },
  { value: "harm", label: "كلام مسيء أو مؤذٍ" },
  { value: "other", label: "شيء آخر" },
];

/** Where the answer was shown, for whoever reads the report. */
export type ReportPlace = "ask" | "ayah" | "hadith";
const PLACE_LABEL: Record<ReportPlace, string> = {
  ask: "اسأل أثر",
  ayah: "اسأل عن الآية",
  hadith: "اسأل عن الحديث",
};

export type ReplyReport = {
  reason: ReportReason;
  answer: string;
  /** Left out when the reader prefers not to send it. */
  question?: string;
  note?: string;
  place: ReportPlace;
  /** The ayah or hadith the question was about ("2:255", "bukhari 1"). */
  about?: string;
};

/** The first words of every such message; the server names the alert by them. */
export const REPORT_HEADING = "[بلاغ عن جواب «اسأل أثر»]";
/** The inbox takes messages of up to 3,000 characters. */
const MAX_MESSAGE = 3000;
const MAX_NOTE = 500;
const MAX_QUESTION = 600;

const clip = (text: string, limit: number) => (text.length <= limit ? text : `${text.slice(0, limit - 1).trimEnd()}…`);

/** The message as it is stored. The answer gets whatever room the rest leaves. */
export function buildReport(report: ReplyReport): string {
  const reason = REPORT_REASONS.find((item) => item.value === report.reason)?.label ?? "";
  const links = extractSources(report.answer).sources.map((source) => source.url);
  const head = [
    REPORT_HEADING,
    `السبب: ${reason}`,
    report.note?.trim() ? `ملاحظة: ${clip(report.note.trim(), MAX_NOTE)}` : "",
    report.about ? `عن: ${report.about}` : "",
    report.question?.trim() ? `السؤال: ${clip(report.question.trim(), MAX_QUESTION)}` : "",
  ].filter(Boolean).join("\n");
  const tail = [
    links.length > 0 ? `روابط الجواب: ${clip(links.join(" "), 400)}` : "",
    `النسخة: ${APP_VERSION} · ${Capacitor.getPlatform()} · ${PLACE_LABEL[report.place]}`,
  ].filter(Boolean).join("\n");
  const room = MAX_MESSAGE - head.length - tail.length - "\nالجواب: \n".length;
  return `${head}\nالجواب: ${clip(replyToPlainText(report.answer), Math.max(200, room))}\n${tail}`;
}

export type ReportResult = "sent" | "limit" | "offline" | "failed";

export async function sendReport(report: ReplyReport, fetcher: typeof fetch = fetch): Promise<ReportResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetcher(FEEDBACK_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      signal: controller.signal,
      // "content" is the inbox's kind for notes about what the app says. Never shared further.
      body: JSON.stringify({ category: "content", message: buildReport(report), share_consent: false, website: "" }),
    });
    if (response.ok) return "sent";
    return response.status === 429 ? "limit" : "failed";
  } catch {
    return "offline";
  } finally {
    clearTimeout(timeout);
  }
}

export const REPORT_RESULT_MESSAGE: Record<ReportResult, string> = {
  sent: "وصلنا بلاغك، جزاك الله خيرًا. سنراجع هذا الجواب.",
  limit: "وصلت إلى الحد اليومي من الرسائل. جرّب غدًا إن شاء الله.",
  offline: "تعذّر الإرسال. تأكد من اتصالك بالإنترنت ثم أعد المحاولة.",
  failed: "تعذّر الإرسال الآن. أعد المحاولة بعد قليل.",
};
