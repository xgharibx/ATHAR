// @vitest-environment jsdom
/** Android's own ear, as the page asks for it (src/hifz2/ear/nativeEar.ts): the phone is played by hand here. */
import { describe, expect, it, vi } from "vitest";
import type { EarNews } from "@/hifz2/ear/ear";
import { nativeEar } from "@/hifz2/ear/nativeEar";

const phone = vi.hoisted(() => ({ calls: [] as unknown[], tapes: 0 }));
vi.mock("@capacitor/core", async (real) => ({
  ...(await real<typeof import("@capacitor/core")>()),
  registerPlugin: () => ({
    addListener: async () => ({ remove: async () => undefined }),
    open: async (o: { tape?: string }) => (phone.calls.push(["open", o.tape]), { tape: ++phone.tapes }),
    close: async () => ({ recited: [], frames: 0 }),
    since: async () => ({ seq: 0, events: [], view: { words: [], state: "" }, behind: 0 }),
    // Every sitting has a sound of its own: its number, over and over.
    tape: async ({ tape, from, to }: { tape: number; from: number; to: number }) => ({ pcm: Buffer.from(new Int16Array((to - from) * 320).fill(tape).buffer).toString("base64") }),
    levels: async ({ tape }: { tape: number }) => ({ levels: Buffer.from([tape * 2]).toString("base64") }),
    dropTape: async ({ tape }: { tape: number }) => void phone.calls.push(["drop", tape]),
  }),
}));

const news = (): EarNews => ({ onNews: () => undefined, onLevel: () => undefined, onTrouble: () => undefined });

describe("the phone's ear", () => {
  it("a sitting's sound is its own, also when another has begun; and goes by itself", async () => {
    const one = await nativeEar.open({ ranges: null, habits: null, tape: "file" }, news());
    await one.close();
    const two = await nativeEar.open({ ranges: null, habits: null, tape: "file" }, news());
    expect([(await one.tape!.read(0, 2))![0], (await two.tape!.read(0, 2))![0]]).toEqual([1, 2]);
    expect([[...(await one.tape!.levels())], [...(await two.tape!.levels())]]).toEqual([[-99], [-98]]);
    one.tape!.drop();
    two.tape!.drop();
    await vi.waitFor(() => expect(phone.calls).toEqual([["open", "file"], ["open", "file"], ["drop", 1], ["drop", 2]]));
  });

  it("holds no sound unless it is asked to", async () => {
    expect((await nativeEar.open({ ranges: null, habits: null }, news())).tape).toBeUndefined();
  });
});
