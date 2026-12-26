#!/usr/bin/env node
/**
 * Android's back button on a real phone screen (an emulator, set up by
 * ../big-text-check/device.sh): the key itself is pressed, and a widget's
 * screen is asked for as the widgets do it. Each case was once a dead end, a
 * pile of screens or a sheet left open; src/lib/appHistory.ts says what back
 * means, and tests/appHistory.test.tsx checks the same in a browser's stead.
 * And what the app remembers: a page left open in a tab, and the page that was
 * open when Android closed the app in the background (tests/keptScreens.test.tsx).
 *
 *   CHECK=tools/scripts/back-check/check.mjs FONT_SCALE=1.0 DENSITY=420 \
 *     tools/scripts/big-text-check/device.sh <app-debug.apk> <output folder>
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const out = process.argv[2] ?? "back-check";
mkdirSync(out, { recursive: true });
const PACKAGE = "com.athar.adhkar";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const adb = (...args) => execFileSync("adb", args, { maxBuffer: 64 * 1024 * 1024, timeout: 60_000 }).toString();
const within = (ms, promise, what) => {
  let timer;
  return Promise.race([promise, new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(`${what}: no answer in ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(timer));
};

// ── The page, over the web view's DevTools (a debug build has them on) ───────

let socket;
let nextId = 1;
const pending = new Map();
/** The app was started anew: its web view has a DevTools socket of its own. */
async function connect(tries = 60) {
  try { socket?.close(); } catch { /* closed with the app */ }
  for (let i = 0; i < tries; i++) {
    try {
      const pid = adb("shell", "pidof", PACKAGE).trim().split(/\s+/)[0];
      adb("forward", "tcp:9222", `localabstract:webview_devtools_remote_${pid}`);
      const list = await (await fetch("http://127.0.0.1:9222/json")).json();
      const page = list.find((t) => t.type === "page" && t.url.startsWith("https://localhost"));
      if (page) {
        socket = new WebSocket(page.webSocketDebuggerUrl);
        socket.addEventListener("message", (event) => {
          const msg = JSON.parse(event.data);
          const answer = pending.get(msg.id);
          pending.delete(msg.id);
          if (typeof answer === "function") answer(msg);
        });
        await within(10_000, new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); }), "the page's DevTools");
        return;
      }
    } catch { /* not up yet */ }
    await sleep(1000);
  }
  throw new Error("No Athar web view to talk to");
}
async function send(method, params = {}, ms = 20_000) {
  const id = nextId++;
  socket.send(JSON.stringify({ id, method, params }));
  return within(ms, new Promise((resolve) => pending.set(id, resolve)), method).finally(() => pending.delete(id));
}
async function evaluate(expression, ms) {
  const { result } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, ms);
  if (result?.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails).slice(0, 300));
  return result?.result?.value;
}
/** Asks the page until it says yes. (A page that is left while it is asked never answers: it is asked again.) */
async function until(expression, what, ms = 30_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if (await evaluate(expression, 5_000)) return; } catch { /* between two pages */ }
    if (socket.readyState !== WebSocket.OPEN) await connect();
    await sleep(250);
  }
  throw new Error(`${what}: not after ${ms / 1000} s`);
}
/** Where the app is, and that the page before has left it (src/lib/screenMotion.ts). */
const place = async () => {
  await until(`!document.querySelector("[data-leaving], [data-coming], [data-beneath]")`, "the page before gone", 3000);
  return evaluate("location.pathname");
};
const drawn = (path) => until(`location.pathname === ${JSON.stringify(path)} && !!document.querySelector("main, .q2")?.textContent?.trim()`, `${path} on screen`, 60_000);

// ── The phone ────────────────────────────────────────────────────────────────

const inFront = () => /(topResumedActivity|mResumedActivity|ResumedActivity)[^\n]*com\.athar\.adhkar\//.test(adb("shell", "dumpsys", "activity", "activities"));
/** As a widget, a shortcut or a notification opens a screen (AtharWidgetProvider.EXTRA_ROUTE). */
const widget = (route) => adb("shell", "am", "start", "-W", "-n", `${PACKAGE}/.AtharActivity`, ...(route ? ["--es", "athar_route", route] : []));
/** The app closed, then opened: from its icon, or by a widget on `route`. */
async function open(route) {
  adb("shell", "am", "force-stop", PACKAGE);
  await sleep(1000);
  widget(route);
  try { await connect(20); } catch {
    // Started while a slow phone was still closing it, it is closed with the rest: the home screen is there, and nothing
    // has crashed. Then it is started once more. An app that crashed is a wrong answer.
    const crash = adb("logcat", "-d", "-b", "crash");
    if (crash.includes(PACKAGE)) throw new Error(`the app crashed: ${crash.split("\n").find((l) => l.includes("Exception") || l.includes(PACKAGE))}`);
    console.log(`  (the phone had not started it; in front: ${inFront()}; started again)`);
    widget(route);
    await connect();
  }
  await drawn(route ?? "/");
  await sleep(2500);
}
/** The phone's back button. Tells where it led: a screen, or out of the app. */
async function back() {
  const from = await place();
  const sheets = await evaluate("document.querySelectorAll('[role=dialog]').length");
  adb("shell", "input", "keyevent", "KEYCODE_BACK");
  for (let i = 0; i < 24; i++) {
    await sleep(250);
    if (!inFront()) return "OUT";
    try {
      if ((await place()) !== from) { await sleep(700); return await place(); }
      if ((await evaluate("document.querySelectorAll('[role=dialog]').length")) < sheets) return "closed";
    } catch (error) {
      // It was leaving as it was asked: a page out of sight does not answer.
      if (!inFront()) return "OUT";
      throw error;
    }
  }
  return "NOTHING";
}
async function pressOut() {
  const steps = [];
  for (let i = 0; i < 10 && steps.at(-1) !== "OUT" && steps.at(-1) !== "NOTHING"; i++) steps.push(await back());
  return steps;
}
const tap = async (selector, then) => {
  await until(`!!document.querySelector(${JSON.stringify(selector)})`, `${selector} on screen`);
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  if (then) await drawn(then);
  await sleep(700);
};
const tab = (name, path) => tap(`.u-tab[aria-label^="${name}"]`, path);
/** The page that is seen, and not those that wait beneath it (src/components/KeptScreens.tsx). */
const SEEN = `document.querySelector(".kept.frame[data-on] .screen[data-on]")`;
/** The words that stand there, nearest to a little above the middle and aside from it (between two cards there are none). */
async function words() {
  const said = await evaluate(`[0.45, 0.48, 0.51, 0.54, 0.42, 0.39].map((y) => document.elementsFromPoint(innerWidth * 0.3, innerHeight * y).find((e) => ${SEEN}.contains(e) && e.offsetHeight < innerHeight / 2 && e.textContent.trim())?.textContent.trim().slice(0, 40)).find(Boolean)`);
  if (!said) throw new Error("no words on the screen to compare");
  return said;
}
/**
 * How far down the glass the page begins, in its own pixels: below the phone's bar, on an older WebView. Told by a
 * finger that is laid on the page at (x, y) and drawn away: that is no tap.
 */
let begins;
async function pageBegins(x, y) {
  if (begins !== undefined) return begins;
  const dpr = await evaluate("devicePixelRatio");
  const finger = (what, across) => adb("shell", "input", "motionevent", what, String(Math.round((x + across) * dpr)), String(Math.round(y * dpr)));
  await evaluate(`window.laid = null; addEventListener("pointerdown", (e) => { window.laid ??= e.clientY; }, { capture: true, once: true })`);
  finger("DOWN", 0);
  await sleep(600);
  const at = await evaluate("window.laid");
  for (const across of [15, 30, 60]) finger("MOVE", across);
  finger("UP", 60);
  await sleep(1200);
  if (typeof at !== "number") throw new Error("the page felt no finger");
  return (begins = y - at);
}
/** Android closes the app as it does when it needs the memory: out of sight, and without a word to it. */
async function closedByThePhone() {
  adb("shell", "input", "keyevent", "KEYCODE_HOME");
  // Time for its saved state, and for the page's storage to reach the disk.
  await sleep(9000);
  for (let i = 0; i < 20; i++) {
    adb("shell", "am", "kill", PACKAGE);
    await sleep(1000);
    let running = "";
    try { running = adb("shell", "pidof", PACKAGE).trim(); } catch { /* none */ }
    if (!running) return;
  }
  throw new Error("Android would not close the app");
}

const CASES = [
  ["a widget opens the closed app: up through the screens above, then out", async () => { await open("/hadith/bukhari/7"); return pressOut(); }, ["/hadith/bukhari", "/", "OUT"]],
  ["and after going in and coming back (the button was dead here)", async () => { await open("/quran"); await tap('[aria-label="البحث في القرآن"]', "/quran/search"); return pressOut(); }, ["/quran", "/", "OUT"]],
  ["the five tabs: one press is the home, the next leaves", async () => { await open(); await tab("القرآن", "/quran"); await tab("الصلاة", "/prayer-times"); await tab("السبحة", "/sebha"); await tab("اكتشف", "/explore"); return pressOut(); }, ["/", "OUT"]],
  ["a widget over a page being read: back to it", async () => { await open(); await tab("اكتشف", "/explore"); widget("/qadaa"); await drawn("/qadaa"); await sleep(1200); return pressOut(); }, ["/explore", "/", "OUT"]],
  ["a page left open in a tab, with what was typed in it", async () => {
    await open();
    await tab("القرآن", "/quran");
    await tap('[aria-label="البحث في القرآن"]', "/quran/search");
    await evaluate(`(() => { const box = ${SEEN}.querySelector("input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(box, "صبر"); box.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(600);
    await tab("الصلاة", "/prayer-times");
    await tab("القرآن", "/quran/search");
    return [await evaluate(`${SEEN}.querySelector("input").value`), ...await pressOut()];
  }, ["صبر", "/quran", "/", "OUT"]],
  ["Android closed it in the background: opened again where it was", async () => {
    await open();
    await tab("اكتشف", "/explore");
    await evaluate(`[...${SEEN}.querySelectorAll("a, button")].find((e) => e.textContent.includes("أسماء الله الحسنى")).click()`);
    await drawn("/asma");
    await sleep(1200);
    await evaluate("scrollTo(0, 1500)");
    await sleep(900);
    const left = await words();
    console.log(`  (left at «${left}», ${await evaluate("Math.round(scrollY)")} down)`);
    await closedByThePhone();
    // By its icon, as a person opens it.
    adb("shell", "am", "start", "-W", "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-n", `${PACKAGE}/.AtharActivity`);
    await connect();
    await until("!!document.querySelector('.screen[data-on]')?.textContent?.trim()", "the app opened again", 90_000);
    await until(`!!${SEEN}?.querySelector("h1, h2, h3")`, "its page", 60_000);
    await sleep(3500);
    const found = await words();
    return [await place(), found === left ? "the same words" : `«${left}», now «${found}»`, ...await pressOut()];
  }, ["/asma", "the same words", "/explore", "/", "OUT"]],
  ["the gesture: the page follows the finger, the one beneath is seen, and called off it returns", async () => {
    adb("shell", "cmd", "overlay", "enable-exclusive", "--category", "com.android.internal.systemui.navbar.gestural");
    // The emulator has its animations off (device.sh), which a page hears as a wish for less motion: nothing would move.
    for (const what of ["window_animation_scale", "transition_animation_scale", "animator_duration_scale"]) adb("shell", "settings", "put", "global", what, "1");
    await sleep(6000);
    await open();
    await tab("اكتشف", "/explore");
    await evaluate(`[...${SEEN}.querySelectorAll("a, button")].find((e) => e.textContent.includes("أسماء الله الحسنى")).click()`);
    await drawn("/asma");
    await sleep(1500);
    const [width, height] = /(\d+)x(\d+)\s*$/.exec(adb("shell", "wm", "size").trim()).slice(1).map(Number);
    const finger = (what, x) => adb("shell", "input", "motionevent", what, String(Math.round(width * x)), String(Math.round(height * 0.45)));
    const seen = () => evaluate(`document.querySelector("[data-beneath]")?.textContent.includes("القرآن الكريم") ? "the one beneath is seen" : "only the page"`);
    await evaluate(`(() => { const real = window.__atharBackPreview; window.steps = 0; window.__atharBackPreview = (at, edge) => { if (at !== "cancel") window.steps++; real(at, edge); }; })()`);
    const pull = async () => { finger("DOWN", 0.998); for (const x of [0.96, 0.9, 0.8, 0.7, 0.6, 0.5, 0.45]) finger("MOVE", x); await sleep(500); };
    const callOff = async () => { for (const x of [0.6, 0.8, 0.95, 0.998]) finger("MOVE", x); finger("UP", 0.998); await sleep(1500); };
    await pull();
    console.log(`  (the page heard ${await evaluate("window.steps")} steps of the gesture; less motion asked for: ${await evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")})`);
    if (!(await evaluate("window.steps"))) {
      await callOff();
      adb("shell", "settings", "put", "global", "enable_back_animation", "1");
      await sleep(4000);
      await pull();
      console.log(`  (with Android 14's developer setting for it: ${await evaluate("window.steps")})`);
    }
    const held = await seen();
    await callOff();
    const off = [await place(), await seen()];
    await pull();
    finger("UP", 0.45);
    await drawn("/explore");
    await sleep(900);
    return [held, ...off, await place(), ...await pressOut()];
  }, ["the one beneath is seen", "/asma", "only the page", "/explore", "/", "OUT"]],
  ["a finger on a control: it is seen to be pressed, and a tap beside a small one is its own", async () => {
    const dpr = await evaluate("devicePixelRatio");
    const input = (...what) => adb("shell", "input", ...what.map((n) => (typeof n === "number" ? String(Math.round(n * dpr)) : n)));
    const control = async (name) => evaluate(`(() => { const b = [...${SEEN}.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith("${name}")).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, half: b.height / 2 }; })()`);
    const listen = () => evaluate(`(() => {
      window.felt = null;
      const control = (e) => e.target.closest("button, a");
      addEventListener("pointerdown", (e) => { const it = control(e); window.felt = { y: e.clientY }; setTimeout(() => { window.felt.look = it && getComputedStyle(it).filter; }, 500); }, true);
      addEventListener("click", (e) => { window.felt.hit = control(e)?.textContent.trim(); }, true);
    })()`);
    // One with no press of its own.
    await open("/asma");
    await listen();
    const tab = await control("محفوظة");
    const below = await pageBegins(tab.x, tab.y);
    const at = (await control("محفوظة")).y + below;
    await evaluate("window.felt = null");
    input("motionevent", "DOWN", tab.x, at);
    await sleep(700);
    const pressed = await evaluate("window.felt");
    input("motionevent", "UP", tab.x, at);
    await sleep(700);
    // And one of 26 px.
    await open("/seerah");
    await listen();
    const chip = await control("الولادة");
    input("tap", chip.x, chip.y + below - chip.half - 6);
    await sleep(900);
    const near = await evaluate("window.felt");
    console.log(`  (the page begins ${Math.round(below)} px down; pressed: ${JSON.stringify(pressed)}; a tap 6 px above a control of ${Math.round(chip.half * 2)}: ${JSON.stringify(near)})`);
    return [pressed?.look, near?.hit?.startsWith("الولادة") ? "the tap beside it was its own" : `the tap beside it went to «${near?.hit}»`];
  }, ["opacity(0.62)", "the tap beside it was its own"]],
  ["behind the phone's bars is the colour of the theme, and not the green of the launch", async () => {
    await open();
    await sleep(1500);
    // What the glass shows, as it is: its size, two more numbers, then four bytes for each point.
    const glass = execFileSync("adb", ["exec-out", "screencap"], { maxBuffer: 64 * 1024 * 1024, timeout: 60_000 });
    const [width, height] = [glass.readUInt32LE(0), glass.readUInt32LE(4)];
    const from = glass.length - width * height * 4;
    const colour = (x, y) => `#${glass.subarray(from + (y * width + x) * 4, from + (y * width + x) * 4 + 3).toString("hex")}`;
    const bars = [colour(Math.round(width * 0.35), 5), colour(5, height - 5)];
    console.log(`  (at the top ${bars[0]}, at the foot ${bars[1]}; the launch is #2f4f37; the page is ${await evaluate("innerHeight * devicePixelRatio")} px of ${height})`);
    return bars.map((bar) => (bar === "#2f4f37" ? "the launch" : "not the launch"));
  }, ["not the launch", "not the launch"]],
  ["the keyboard's key says «بحث», and puts the keyboard away", async () => {
    await open("/asma");
    await evaluate(`${SEEN}.querySelector("input[type=search]").focus()`);
    await sleep(500);
    // By a finger too: Android asks for a keyboard only then.
    const dpr = await evaluate("devicePixelRatio");
    const box = await evaluate(`(() => { const b = ${SEEN}.querySelector("input[type=search]").getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
    const below = await pageBegins(box.x, box.y + 160);
    adb("shell", "input", "tap", String(Math.round(box.x * dpr)), String(Math.round((box.y + below) * dpr)));
    await sleep(2500);
    const asked = [...adb("shell", "dumpsys", "input_method").matchAll(/imeOptions=0x([0-9a-f]+)/g)].map((m) => parseInt(m[1], 16) & 0xff);
    console.log(`  (the keys Android was asked for: ${asked.join(", ")}; 3 is «search»)`);
    const writing = await evaluate("document.activeElement?.tagName");
    await evaluate(`window.heard = []; for (const t of ["keydown", "beforeinput", "blur"]) addEventListener(t, (e) => { window.heard.push([t, e.key ?? e.inputType ?? "", e.isComposing ? "composing" : ""].join(" ").trim()); }, true)`);
    // The key itself, at the foot of the keyboard, where its lens stands. (An Enter sent by adb is one of a keyboard of
    // keys: Android takes that for itself, to leave touch.)
    const [width, height] = /(\d+)x(\d+)\s*$/.exec(adb("shell", "wm", "size").trim()).slice(1).map(Number);
    adb("shell", "input", "tap", String(Math.round(width * 0.92)), String(Math.round(height * 0.908)));
    await sleep(1500);
    console.log(`  (the page heard: ${(await evaluate("window.heard")).join(", ")}; a coarse pointer: ${await evaluate("matchMedia('(pointer: coarse)').matches")})`);
    return [asked.includes(3) ? "search" : "another key", writing, (await evaluate("document.activeElement?.tagName")) === "INPUT" ? "still writing" : "away"];
  }, ["search", "INPUT", "away"]],
  ["the search is open: back closes it first", async () => { await open(); await tap("[data-app-search]"); await until("!!document.querySelector('[role=dialog]')", "the search"); await sleep(900); return pressOut(); }, ["closed", "OUT"]],
];

// The first run done: put there before the app's own code runs, for the app that
// is open would write its own over it. Then time for it to reach the disk.
await connect();
await until("document.readyState === 'complete' && !!document.querySelector('#root')?.firstChild", "the app", 90_000);
await send("Page.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: `
  localStorage.setItem("noor_store_v1", JSON.stringify({ state: { onboardingDone: true, prefs: { designMode: "ufuq", ufuqLook: "plain", theme: "forest" } }, version: 40 }));
  localStorage.setItem("athar_design_switch_seen", "1");
  localStorage.setItem("athar:permissions-asked:v1", JSON.stringify(["notifications", "location", "exactAlarm"]));
  localStorage.setItem("noor_swipe_hint_shown", "1");
` });
// The page that is open goes on answering for a while on a slow phone: it is told from the new one.
await evaluate("window.beforeReload = true");
await send("Page.reload");
await until("!window.beforeReload && document.readyState === 'complete'", "the app opened anew", 90_000);
await drawn("/");
await until("document.querySelectorAll('[role=dialog]').length === 0", "nothing open at the start");
await sleep(9000);

const report = [];
for (const [name, run, want] of CASES) {
  let got;
  // One more try for a phone that hung, never for a wrong answer.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try { got = await run(); break; } catch (error) { got = [`${String(error).slice(0, 200)}`]; console.log(`  (attempt ${attempt}: ${got[0]})`); }
  }
  const right = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${right ? "✓" : "✗"} ${name}\n    ${got.join(" → ")}${right ? "" : `\n    wanted: ${want.join(" → ")}`}`);
  report.push({ name, got, want, right });
  if (!right) try { writeFileSync(`${out}/${report.length}.png`, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64 * 1024 * 1024, timeout: 60_000 })); } catch { /* no picture */ }
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
}
try { socket.close(); } catch { /* closed with the app */ }
const wrong = report.filter((c) => !c.right).length;
console.log(wrong ? `${wrong} of ${CASES.length} wrong` : `All ${CASES.length} right`);
process.exitCode = wrong ? 1 : 0;
