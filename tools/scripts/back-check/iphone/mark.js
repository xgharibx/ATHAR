// Added by iphone.sh to the copy of the app it installs on the simulator: the
// first run done, and where the page is, as a small picture's description: its
// address, how far it is scrolled, whether a page is still leaving or a sheet is
// open, and once it stands still the words there.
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
  let before = "";
  setInterval(() => {
    const at = `place:${location.pathname} y:${Math.round(scrollY)}`;
    const seen = document.querySelector(".kept.frame[data-on] .screen[data-on]");
    const moving = document.querySelector("[data-leaving], [data-coming]") ? " moving" : "";
    const open = "sheet" in document.body.dataset ? " open" : "";
    const said = `${at}${moving}${open} words:${at === before && seen ? wordsOn(seen) : ""}`;
    before = at;
    if (mark.getAttribute("aria-label") !== said) mark.setAttribute("aria-label", said);
  }, 100);
});
