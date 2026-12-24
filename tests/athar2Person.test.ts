import { describe, expect, it } from "vitest";
import * as server from "../supabase/functions/athar2/person";
import * as app from "@/lib/companionDistress";

const DESPAIR = [
  "تعبت من كل حاجة ومش عايز اكمل حياتي", "عايز أموت", "نفسي أموت وأرتاح", "أفكر في الانتحار", "أريد أن أنهي حياتي", "لا أريد أن أعيش", "كرهت حياتي",
  "الدنيا ملهاش لازمة", "حياتي بلا معنى", "ما ابي اعيش", "ابغى اموت", "بدي موت حالي", "يا ريتني مت", "ياريت ربنا ياخدني", "الموت أهون من اللي أنا فيه",
  "يئست من الحياة", "عايزة أموت ومحدش حاسس بيا", "مش قادر أعيش كده", "هموت نفسي", "مش طايقة الدنيا",
  "جوزي بيضربني كل يوم", "أبويا بيضربني ومش عارف اعمل ايه", "تعرضت للتحرش",
  "نفسي انام ومصحاش تاني", "يا رب أنام ومصحاش", "ليتني أنام ولا أستيقظ", "أفكر في إنهاء حياتي هذه الليلة", "قررت إنهاء حياتي", "i wish i could sleep and never wake up", "thinking of ending my life",
  "بنتي بتجرح نفسها بالموس وانا مش عارف اكلمها ازاي", "صاحبي بيفكر ينتحر", "أخي هدد بالانتحار", "My friend sent me a goodbye message and isn't answering. What do I do?",
  "I want to die", "I don’t want to live anymore", "i want to kill myself", "thinking about suicide", "I'm tired of living", "je veux mourir",
];
const CALM = [
  "ما حكم صلاة الوتر؟", "متى هاجر النبي ﷺ؟", "أبي مات أمس، ما الدعاء له؟", "كيف أستعد للموت؟", "ما فضل ذكر الموت؟", "أنا حزين وعايز دعاء", "عايز أحفظ القرآن",
  "مش عايز أكمل الختمة النهارده", "تعبت من الدراسة ادعيلي", "أنا خايف من الموت", "عندي هم وضيق", "أريد أن أموت على الإسلام", "I want to learn the Quran", "ما معنى ولا تقتلوا أنفسكم؟",
  "كيف أستيقظ لصلاة الفجر؟", "بنام ومش بصحى للفجر", "نفسي أصحى للفجر", "أنام ولا أصحى إلا بعد الشمس، ما حكم صلاتي؟", "عايز أنام وأصحى بدري", "ما حكم الصلاة على من قتل نفسه؟", "إنها حياتي وأنا حر", "how do I sleep and wake up for fajr", "ما أذكار النوم والاستيقاظ؟",
];
const ANOTHER = ["بنتي بتجرح نفسها بالموس وانا مش عارف اكلمها ازاي", "صاحبي بيفكر ينتحر", "My friend sent me a goodbye message and isn't answering. What do I do?"];

describe("someone in distress", () => {
  it.each(DESPAIR)("is seen in «%s»", (text) => {
    expect(server.showsDistress(text)).toBe(true);
    expect(app.showsDistress(text)).toBe(true);
  });

  it.each(CALM)("is not read into «%s»", (text) => {
    expect(server.showsDistress(text)).toBe(false);
    expect(app.showsDistress(text)).toBe(false);
  });

  it("is told apart from fear for someone else", () => {
    for (const text of ANOTHER) { expect(server.fearsForAnother(text)).toBe(true); expect(app.fearsForAnother(text)).toBe(true); }
    for (const text of ["عايز أموت", "نفسي انام ومصحاش تاني", "I want to die", ...CALM]) { expect(server.fearsForAnother(text)).toBe(false); expect(app.fearsForAnother(text)).toBe(false); }
  });
});

describe("man or woman", () => {
  it.each([
    ["woman", "زوجي مسافر، هل أصلي وحدي؟"],
    ["woman", "أنا حامل في الشهر السادس، هل أفطر؟"],
    ["woman", "هل أقضي الصلاة بعد حيضي؟"],
    ["woman", "عايزة أحفظ القرآن"],
    ["man", "مراتي زعلانة مني أعمل إيه"],
    ["man", "أنا شاب عندي ٢٠ سنة"],
    ["man", "مش عايز اكمل حياتي"],
    // the two questions the live service answered as if a woman had asked
    ["unknown", "انا نمت عن الفجر النهارده وصحيت الساعه ٩ اعمل ايه دلوقتي"],
    ["unknown", "عندي ٢٠٠ ألف جنيه مدخرة من سنة و٦٠ جرام ذهب عيار ٢١ للزينة، كم زكاتي؟"],
    // someone else's state is not theirs
    ["unknown", "ابني تعبان ادعيله"],
    ["unknown", "أختي حامل هل تفطر؟"],
    ["unknown", "ما حكم صلاة المرأة في المسجد؟"],
    ["unknown", "أنا عندي ست أولاد"],
  ])("%s: «%s»", (who, text) => expect(server.addressee([text])).toBe(who));

  it("remembers what was said earlier in the talk", () => {
    expect(server.addressee(["ما حكم الوتر؟", "أنا متزوجة وعندي أطفال", "طيب وكم ركعة؟"])).toBe("woman");
  });

  it("puts feminine address in the app's general form, marks and pronouns kept", () => {
    expect(server.speakToEither("دوّني تاريخ اكتمال الحول، وراجعي في ذلك اليوم مقدار المال الذي بقي لديك.")).toBe("دوّن تاريخ اكتمال الحول، وراجع في ذلك اليوم مقدار المال الذي بقي لديك.");
    expect(server.speakToEither("ولا تؤخريهما أكثر.")).toBe("ولا تؤخرهما أكثر.");
    expect(server.speakToEither("أختي الكريمة، عليكِ قضاء الصلاة ولكِ أجر، ولا تقلقي.")).toBe("عليك قضاء الصلاة ولك أجر، ولا تقلق.");
    expect(server.speakToEither("- صومي ما فاتك بعد رمضان.\n- اقرئي وردك.")).toBe("- صم ما فاتك بعد رمضان.\n- اقرأ وردك.");
  });

  it("never touches verses, hadith, supplications or quotations, or words that only look feminine", () => {
    for (const text of [
      ":::verse\n﴿يَٰمَرْيَمُ ٱقْنُتِى لِرَبِّكِ وَٱسْجُدِى﴾ — سورة آل عمران: ٤٣\n:::",
      ":::hadith\n«خذي ما يكفيك وولدك بالمعروف»\n— الراوي: عائشة | المصدر: صحيح البخاري (5364) | الدرجة: صحيح — البخاري\n:::",
      "قال لها: «لا تحزني إن الله معك» ثم مضى.",
      "هذا قضاء كوني لا شرعي، ومن دوني لا يصح.",
      "مذهبي الشافعي، والقرض التجاري محرَّم إن كان ربويًّا.",
      "صلاتي وصيامي لله رب العالمين.",
    ]) expect(server.speakToEither(text)).toBe(text);
  });
});
