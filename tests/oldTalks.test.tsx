// @vitest-environment jsdom
/** The talks people had with the first «أثر» stay theirs: to read exactly as they were answered, and to remove. */
import "fake-indexeddb/auto";
import Dexie from "dexie";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearOldTalks, listOldTalks } from "@/athar2/OldTalks";
import { clearTalks } from "@/athar2/talks";
import { TalksPanel } from "@/athar2/TalksPanel";
import { accountScopedDatabaseName, accountScopedStorageKey, type AccountStorageOwner, setAccountStorageOwner } from "@/lib/accountStorageScope";
import { copyConversationsBetweenOwners } from "@/lib/companionHistory";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/lib/appDialogs", () => ({ askConfirm: async () => true }));

/** As version 1.2.154 wrote them. */
const REPLY = "**الوتر سنة مؤكدة.**\n\n:::hadith\n«الوتر حق على كل مسلم»\n— المصدر: إرشاد الساري (2/228) | الدرجة: إسناده صحيح — القسطلاني\n:::\n\n:::reminder\n{\"title\":\"الوتر\",\"atTimeOfDay\":\"22:00\"}\n:::";
async function wrote(owner: AccountStorageOwner, id: string, title: string, at: number) {
  const db = new Dexie(accountScopedDatabaseName("athar-companion-v1", owner));
  db.version(1).stores({ conversations: "id, updatedAt" });
  db.version(2).stores({ conversations: "id, updatedAt, pinned, pinnedAt" });
  await db.table("conversations").put({ id, title, messages: [{ role: "user", content: title }, { role: "assistant", content: REPLY }], createdAt: at, updatedAt: at });
  db.close();
}
const pinned = (owner: AccountStorageOwner, text: string) => localStorage.setItem(accountScopedStorageKey("noor_companion_pins_v1", owner), JSON.stringify([{ id: `pin_${owner}`, text, savedAt: 5 }]));

let root: Root, box: HTMLElement;
beforeEach(async () => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof matchMedia;
  localStorage.clear(); setAccountStorageOwner("local"); await clearOldTalks(); await clearTalks();
  box = document.body.appendChild(document.createElement("div")); root = createRoot(box);
});
afterEach(() => { act(() => root.unmount()); box.remove(); setAccountStorageOwner("local"); });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const text = () => document.body.textContent ?? "";
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").includes(name))!;
const open = async () => { act(() => root.render(<MemoryRouter><TalksPanel open onClose={() => undefined} current="" onOpen={() => undefined} onGone={() => undefined} onAbout={() => undefined} kept={0} onKept={() => undefined} /></MemoryRouter>)); await settle(); };

describe("talks with the first «أثر»", () => {
  it("belong each to its own account, the pinned replies with them", async () => {
    await wrote("local", "c1", "ما حكم الوتر؟", 1); pinned("local", "ردّ محفوظ");
    setAccountStorageOwner("user:old-a");
    expect(await listOldTalks()).toEqual([]);
    await copyConversationsBetweenOwners("local", "user:old-a");
    expect((await listOldTalks()).map((t) => t.title)).toEqual(["ما حكم الوتر؟"]);
    setAccountStorageOwner("local");
    expect((await listOldTalks()).map((t) => [t.title, t.pin === true])).toEqual([["ردّ محفوظ", true], ["ما حكم الوتر؟", false]]);
  });

  it("stand under today's, and open as they were answered, with nothing of their inner marks", async () => {
    await wrote("local", "c1", "ما حكم الوتر؟", 1);
    await open();
    expect(text()).toContain("محادثاتك مع أثر السابق");
    await act(async () => { button("ما حكم الوتر؟").click(); });
    await settle();
    expect(text()).toContain("الوتر سنة مؤكدة."); expect(text()).toContain("الوتر حق على كل مسلم"); expect(text()).toContain("إسناده صحيح");
    expect(text()).not.toMatch(/:::|atTimeOfDay|\*\*/);
  });

  it("are removed one by one, or all at once with the new ones", async () => {
    await wrote("local", "c1", "الأولى", 1); await wrote("local", "c2", "الثانية", 2); pinned("local", "ردّ محفوظ");
    await open();
    await act(async () => { button("احذف «الأولى»").click(); });
    await settle();
    expect((await listOldTalks()).map((t) => t.title)).toEqual(["ردّ محفوظ", "الثانية"]);
    await act(async () => { button("احذف كل المحادثات").click(); });
    await settle();
    expect(await listOldTalks()).toEqual([]);
    expect(text()).not.toContain("محادثاتك مع أثر السابق");
  });

  it("are not spoken of to someone who never had any", async () => {
    await open();
    expect(text()).not.toContain("أثر السابق");
  });
});
