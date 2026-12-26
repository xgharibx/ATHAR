// Added by iphone.sh to the copy of the app it installs on the simulator: the
// first run done, and where the page is, as a small picture's description: its
// address, how far it is scrolled, whether a page is still leaving, and once it
// stands still the words there.
// (The night look, whatever the hour: BackCheck.swift looks for a white sheet.)
if (!localStorage.getItem("back-check")) {
  localStorage.setItem("back-check", "1");
  localStorage.setItem("noor_store_v1", JSON.stringify({ state: { onboardingDone: true, prefs: { designMode: "ufuq", ufuqLook: "plain", ufuqPalette: "night", theme: "forest" } }, version: 40 }));
  localStorage.setItem("athar_design_switch_seen", "1");
  localStorage.setItem("athar:permissions-asked:v1", JSON.stringify(["notifications", "location", "exactAlarm"]));
  localStorage.setItem("noor_swipe_hint_shown", "1");
}
// The words nearest to a little above the middle, aside from it: between two cards there are none.
const wordsOn = (screen) => {
  for (const y of [0.45, 0.48, 0.51, 0.54, 0.42, 0.39]) {
    const there = document.elementsFromPoint(innerWidth * 0.3, innerHeight * y).find((e) => screen.contains(e) && e.offsetHeight < innerHeight / 2 && e.textContent.trim());
    if (there) return there.textContent.trim().replace(/\s+/g, " ").slice(0, 40);
  }
  return "";
};
addEventListener("DOMContentLoaded", () => {
  const mark = document.createElement("div");
  mark.setAttribute("role", "img");
  mark.style.cssText = "position:fixed;left:2px;bottom:40%;width:10px;height:10px;z-index:99999;pointer-events:none;background:#7f7f7f";
  document.body.appendChild(mark);
  // And beside it, how often the iPhone's own swipe over something open has reached the page.
  const heard = mark.cloneNode();
  heard.style.left = "26px";
  const times = { preview: 0, close: 0 };
  const listen = (name, what) => {
    const real = window[name];
    if (!real || real.counted) return;
    window[name] = Object.assign((...said) => { times[what]++; return real(...said); }, { counted: true });
  };
  document.body.appendChild(heard);
  // And beside it, how what the finger is on looks after a moment, and what a tap went to.
  const felt = mark.cloneNode();
  felt.style.left = "14px";
  felt.setAttribute("aria-label", "felt:");
  document.body.appendChild(felt);
  const control = (e) => e.target.closest?.("button, a");
  addEventListener("pointerdown", (e) => { const it = control(e); felt.setAttribute("aria-label", "felt:"); setTimeout(() => felt.setAttribute("aria-label", `felt:${it ? getComputedStyle(it).filter : "nothing"}`), 300); }, true);
  addEventListener("click", (e) => setTimeout(() => felt.setAttribute("aria-label", `${felt.getAttribute("aria-label")} hit:${control(e)?.textContent.trim() ?? ""}`), 400), true);
  let before = "";
  setInterval(() => {
    const at = `place:${location.pathname} y:${Math.round(scrollY)}`;
    const seen = document.querySelector(".kept.frame[data-on] .screen[data-on]");
    const moving = document.querySelector("[data-leaving], [data-coming]") ? " moving" : "";
    const said = `${at}${moving} words:${at === before && seen ? wordsOn(seen) : ""}`;
    before = at;
    if (mark.getAttribute("aria-label") !== said) mark.setAttribute("aria-label", said);
    listen("__atharBackPreview", "preview");
    listen("__atharBackClose", "close");
    heard.setAttribute("aria-label", `heard the swipe ${times.preview} times, and its end ${times.close}`);
  }, 100);
});
