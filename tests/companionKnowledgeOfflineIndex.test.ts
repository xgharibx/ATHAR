// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { idbGetExtras, idbSetExtras } = vi.hoisted(() => ({
  idbGetExtras: vi.fn(),
  idbSetExtras: vi.fn(),
}));

vi.mock("@/lib/quranIDB", () => ({ idbGetExtras, idbSetExtras }));

const TANZIL_TEXT = readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8");
const TANZIL_META = readFileSync("public/data/quran2/tanzil-meta.json", "utf8");
const DAY_MS = 24 * 60 * 60 * 1000;
const cachedAt = Date.UTC(2026, 0, 1);
const oldIndex = [{ source: "cache:old", sourceLabel: "فهرس سابق", text: "عنصر قديم محفوظ للاستعمال دون اتصال" }];

function sourceResponse(path: string) {
  if (path.includes("data/hadith/sharh/")) {
    return { ok: true, json: async () => ({
      "hadith-1": {
        id: "hadith-1",
        title: "حديث نموذجي",
        hadeeth: "نص الحديث الكامل للبحث في هذا الاختبار",
        attribution: "أبو هريرة",
        explanation: "شرح مفصل ومفيد لهذا الحديث الشريف",
        hints: ["فائدة مهمة"],
      },
    }) };
  }
  if (path.includes("/data/hadith/text/bukhari.json")) {
    return { ok: true, json: async () => ({ key: "bukhari", v: 2, rows: [[1, "retryspecialtoken appears only in the search text and survives long enough for validation", "sahih"]] }) };
  }
  if (path.includes("/data/hadith/text/muslim.json")) {
    return { ok: true, json: async () => ({ key: "muslim", v: 2, rows: [] }) };
  }
  if (path.includes("tafseer-muyassar.json")) {
    return { ok: true, json: async () => ({
      "1": ["", "تفسير مطول كلمةفريدة لهذه الآية يحتوي على أكثر من أربعين حرفاً لاجتياز التحقق"],
    }) };
  }
  // The one Quran text the app ships (Tanzil's), read as the app reads it.
  if (path.endsWith("/data/quran2/tanzil-uthmani.txt")) {
    return { ok: true, text: async () => TANZIL_TEXT };
  }
  if (path.endsWith("/data/quran2/tanzil-meta.json")) {
    return { ok: true, json: async () => JSON.parse(TANZIL_META) };
  }
  throw new Error(`Unexpected knowledge source: ${path}`);
}

async function loadKnowledgeModule() {
  vi.resetModules();
  return import("@/lib/companionKnowledge");
}

beforeEach(() => {
  vi.resetAllMocks();
  idbSetExtras.mockResolvedValue(undefined);
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => sourceResponse(String(input))));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Companion knowledge index cache", () => {
  it("indexes the bundled tafsir's surah-keyed, one-based ayah arrays", async () => {
    idbGetExtras.mockResolvedValue(null);
    const { retrievePassagesAsync } = await loadKnowledgeModule();

    const passages = await retrievePassagesAsync("كلمةفريدة", 3);

    expect(passages).toContainEqual(expect.objectContaining({ source: "tafsir:1:1" }));
  });

  it("verifies Quran references against the bundled Quran text", async () => {
    idbGetExtras.mockResolvedValue(null);
    const { verifyAnswerAsync } = await loadKnowledgeModule();

    await expect(verifyAnswerAsync("سورة الفاتحة:1")).resolves.toMatchObject({ flagged: false });
    await expect(verifyAnswerAsync("سورة البقرة:99999")).resolves.toMatchObject({ flagged: true });
  });

  it("retries Quran verification after a transient bundled-asset failure", async () => {
    idbGetExtras.mockResolvedValue(null);
    let quranRequests = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      if (path.endsWith("/data/quran2/tanzil-uthmani.txt") && quranRequests++ === 0) {
        throw new TypeError("Failed to fetch");
      }
      return sourceResponse(path);
    }));
    const { verifyAnswerAsync } = await loadKnowledgeModule();

    await expect(verifyAnswerAsync("سورة البقرة:1"))
      .resolves.toMatchObject({ flagged: false, notes: [] });
    await expect(verifyAnswerAsync("سورة البقرة:1"))
      .resolves.toMatchObject({ flagged: false, notes: [] });
    expect(quranRequests).toBe(2);
  });

  it("checks explicitly quoted Quran text against its cited local ayah", async () => {
    idbGetExtras.mockResolvedValue(null);
    const { verifyAnswerAsync } = await loadKnowledgeModule();

    await expect(verifyAnswerAsync("قال الله تعالى: ﴿بسم الله الرحمن الرحيم﴾ سورة الفاتحة:1"))
      .resolves.toMatchObject({ flagged: false, notes: [] });
    await expect(verifyAnswerAsync("قال الله تعالى: ﴿بسم ﷲ الرحمن الرحيم﴾ سورة الفاتحة:1"))
      .resolves.toMatchObject({ flagged: false, notes: [] });
    await expect(verifyAnswerAsync("قال الله تعالى: ﴿الحمد لله رب العالمين﴾ سورة الفاتحة:1"))
      .resolves.toMatchObject({ flagged: true, notes: [expect.stringContaining("الاقتباس القرآني")] });
    await expect(verifyAnswerAsync("معنى الآية باختصار: كلامٌ عن رحمة الله، سورة الفاتحة:1"))
      .resolves.toMatchObject({ flagged: false, notes: [] });
  });

  it("warns when a Quran quote is too short for reliable local matching", async () => {
    idbGetExtras.mockResolvedValue(null);
    const { verifyAnswerAsync } = await loadKnowledgeModule();

    await expect(verifyAnswerAsync("قال الله تعالى: ﴿بسم﴾ سورة الفاتحة:1"))
      .resolves.toMatchObject({ flagged: true, notes: [expect.stringContaining("لم أتمكن من مطابقته بثقة")] });
  });

  it("warns when multiple Quran quotes and references cannot be paired unambiguously", async () => {
    idbGetExtras.mockResolvedValue(null);
    const { verifyAnswerAsync } = await loadKnowledgeModule();

    await expect(verifyAnswerAsync("﴿بسم الله الرحمن الرحيم﴾ سورة الفاتحة:1، ﴿ذلك الكتاب﴾ سورة البقرة:2"))
      .resolves.toMatchObject({ flagged: true, notes: [expect.stringContaining("لم أتمكن من مطابقته بثقة")] });
  });

  it("keeps using the previous index when any source fails during an expired rebuild", async () => {
    vi.spyOn(Date, "now").mockReturnValue(cachedAt + 31 * DAY_MS);
    idbGetExtras.mockResolvedValue({ cachedAt, data: oldIndex, buildVersion: 1 });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/data/hadith/text/")) throw new TypeError("Failed to fetch");
      return sourceResponse(String(input));
    }));
    const { retrievePassagesAsync } = await loadKnowledgeModule();

    await expect(retrievePassagesAsync("عنصر", 3)).resolves.toEqual(oldIndex);
    expect(idbSetExtras).not.toHaveBeenCalled();
  });

  it("retries after a failed build and saves only a complete source set", async () => {
    idbGetExtras.mockResolvedValue(null);
    let failSearchIndex = true;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      if (path.includes("/data/hadith/text/") && failSearchIndex) {
        failSearchIndex = false;
        throw new TypeError("Failed to fetch");
      }
      return sourceResponse(path);
    }));
    const { retrievePassagesAsync } = await loadKnowledgeModule();

    await expect(retrievePassagesAsync("retryspecialtoken", 3)).resolves.toEqual([]);
    expect(idbSetExtras).not.toHaveBeenCalled();

    const passages = await retrievePassagesAsync("retryspecialtoken", 3);
    expect(passages).toContainEqual(expect.objectContaining({ source: "searchidx:bukhari:1:0" }));
    await vi.waitFor(() => expect(idbSetExtras).toHaveBeenCalledTimes(1));
    expect(idbSetExtras.mock.calls[0]?.[1]).toMatchObject({ buildVersion: 3 });
    expect(idbSetExtras.mock.calls[0]?.[1].data).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: expect.stringMatching(/^sharh:/) }),
      expect.objectContaining({ source: expect.stringMatching(/^searchidx:/) }),
      expect.objectContaining({ source: expect.stringMatching(/^tafsir:/) }),
    ]));
  });
});
