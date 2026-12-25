// Added by iphone.sh to the copy of the app it installs on the simulator: the
// first run done, and where the page is, as a small picture's description.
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
  setInterval(() => {
    const said = `place:${location.pathname} y:${Math.round(scrollY)}`;
    if (mark.getAttribute("aria-label") !== said) mark.setAttribute("aria-label", said);
  }, 100);
});
