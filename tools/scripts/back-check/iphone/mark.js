// Added by iphone.sh to the copy of the app it installs on the simulator: the
// first run done, and where the page is, as a small picture's description: its
// address, how far it is scrolled, and once it stands still the words there.
// (The night look, whatever the hour: BackCheck.swift looks for a white sheet.)
if (!localStorage.getItem("back-check")) {
  localStorage.setItem("back-check", "1");
  localStorage.setItem("noor_store_v1", JSON.stringify({ state: { onboardingDone: true, prefs: { designMode: "ufuq", ufuqLook: "plain", ufuqPalette: "night", theme: "forest" } }, version: 40 }));
  localStorage.setItem("athar_design_switch_seen", "1");
  localStorage.setItem("athar:permissions-asked:v1", JSON.stringify(["notifications", "location", "exactAlarm"]));
  localStorage.setItem("noor_swipe_hint_shown", "1");
}
addEventListener("DOMContentLoaded", () => {
  const mark = document.createElement("div");
  mark.setAttribute("role", "img");
  mark.style.cssText = "position:fixed;left:2px;bottom:40%;width:10px;height:10px;z-index:99999;pointer-events:none;background:#7f7f7f";
  document.body.appendChild(mark);
  let before = "";
  setInterval(() => {
    const at = `place:${location.pathname} y:${Math.round(scrollY)}`;
    const seen = document.querySelector(".kept.frame[data-on] .screen[data-on]");
    const words = at === before && seen ? document.elementsFromPoint(innerWidth * 0.3, innerHeight * 0.45).find((e) => seen.contains(e) && e.offsetHeight < innerHeight / 2 && e.textContent.trim()) : null;
    before = at;
    const said = `${at} words:${words ? words.textContent.trim().replace(/\s+/g, " ").slice(0, 40) : ""}`;
    if (mark.getAttribute("aria-label") !== said) mark.setAttribute("aria-label", said);
  }, 100);
});
