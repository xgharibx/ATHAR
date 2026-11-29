// @vitest-environment jsdom
/** «Are you sure?» and «name it» open the app's own sheet and answer the caller. */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { AppDialogHost } from "@/components/ui/AppDialogs";
import { askConfirm, askText } from "@/lib/appDialogs";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
function mount() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(<AppDialogHost />));
}
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === label)!;

describe("app dialogs", () => {
  it("asks in the app's sheet and resolves with the answer", async () => {
    mount();
    let answer: Promise<boolean>;
    act(() => {
      answer = askConfirm({ title: "حذف «المفضلة»؟", confirmLabel: "حذف", danger: true });
    });
    expect(document.body.textContent).toContain("حذف «المفضلة»؟");
    act(() => button("حذف").click());
    await expect(answer!).resolves.toBe(true);

    act(() => {
      answer = askConfirm({ title: "بدء ختمة سماع جديدة؟" });
    });
    act(() => button("إلغاء").click());
    await expect(answer!).resolves.toBe(false);
  });

  it("takes a name, and nothing when cancelled", async () => {
    mount();
    let name: Promise<string | null>;
    act(() => {
      name = askText({ title: "اسم القائمة", initial: "قائمتي" });
    });
    const input = document.querySelector("input")!;
    expect(input.value).toBe("قائمتي");
    act(() => button("حفظ").click());
    await expect(name!).resolves.toBe("قائمتي");

    act(() => {
      name = askText({ title: "اسم القائمة" });
    });
    act(() => button("إلغاء").click());
    await expect(name!).resolves.toBeNull();
  });
});
