import { describe, expect, it } from "vitest";
import { ReplyGuard, finalizeReplyDetailed, isUsableReply, writtenInAnotherScript } from "../supabase/functions/companion/guard";

const english = "Praying on time is among the deeds most beloved to Allah.";

describe("«اسأل أثر» answers in the user's language", () => {
  it("tells a question in another language from an Arabic one", () => {
    expect(writtenInAnotherScript("What is the reward of praying on time?")).toBe(true);
    expect(writtenInAnotherScript("ما فضل الصلاة في وقتها؟")).toBe(false);
    expect(writtenInAnotherScript("ما معنى كلمة sabr في القرآن؟")).toBe(false);
  });

  it("keeps an English reply on the server when the question was English", () => {
    expect(isUsableReply(english)).toBe(false);
    expect(isUsableReply(english, true)).toBe(true);
    const kept = finalizeReplyDetailed(english, new ReplyGuard({ quran: null, hadith: [], trustedTexts: [], foreignReplyAllowed: true }));
    expect(kept.text).toContain("Praying on time");
  });
});
