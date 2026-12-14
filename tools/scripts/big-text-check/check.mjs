#!/usr/bin/env node
/**
 * Drives Athar's own web view on an Android emulator (set up by device.sh:
 * font size 200%, display size at its largest) over the Chrome DevTools
 * protocol: seeds a first-run-done profile, opens each screen, takes the
 * phone's own screenshot (status bar and all) and records what detect.mjs
 * finds broken there.
 *
 *   node tools/scripts/big-text-check/check.mjs <out folder>
 * Needs: adb on PATH, the web view's DevTools socket forwarded to 9222.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { detect } from "./detect.mjs";

const out = process.argv[2] ?? "big-text";
mkdirSync(out, { recursive: true });
const ORIGIN = "https://localhost";
// The screens in the reports, and the ones most read. Few, as an emulator
// without a GPU draws slowly (every screen in a browser: the PR's own scan).
const SCREENS = [
  ["ufuq", "/"],
  ["ufuq", "/quran"],
  ["ufuq", "/quran/page/279"],
  ["ufuq", "/prayer-times"],
  ["ufuq", "/c/morning"],
  ["ufuq", "/quran/read/18"],
  ["ufuq", "/settings"],
  ["classic", "/"],
  ["classic", "/quran"],
];

/** The phone still answers (an emulator can crash or freeze): if not, stop and keep what there is. */
function alive() {
  try {
    return execFileSync("adb", ["get-state"], { timeout: 15_000 }).toString().trim() === "device";
  } catch {
    return false;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const adb = (...args) => execFileSync("adb", args, { maxBuffer: 64 * 1024 * 1024, timeout: 60_000 });
const PACKAGE = "com.athar.adhkar";
/** Anything that takes longer than this has hung: give up on it, not on the run. */
const within = (ms, promise, what) =>
  Promise.race([promise, sleep(ms).then(() => { throw new Error(`${what}: no answer in ${ms / 1000} s`); })]);

/** A system screen (a permission page, a dialog) can come over the app: bring it back first. */
function front() {
  try {
    const focus = adb("shell", "dumpsys", "window", "displays").toString().match(/mCurrentFocus=.*$/m)?.[0] ?? "";
    if (focus.includes(PACKAGE)) return;
    console.log(`  (not in front: ${focus.slice(0, 120)}; bringing Athar back)`);
    adb("shell", "input", "keyevent", "KEYCODE_BACK");
    execFileSync("sleep", ["1"]);
    // As a tap on the launcher icon does: back to the running app, not a new one.
    adb("shell", "monkey", "-p", PACKAGE, "-c", "android.intent.category.LAUNCHER", "1");
    execFileSync("sleep", ["3"]);
  } catch (error) {
    console.log(`  (could not check the front app: ${String(error).slice(0, 120)})`);
  }
}

async function target() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch("http://127.0.0.1:9222/json")).json();
      const page = list.find((t) => t.type === "page" && t.url.startsWith(ORIGIN));
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
    await sleep(2000);
  }
  throw new Error("No Athar web view to talk to");
}

let socket;
let nextId = 1;
const pending = new Map();
async function connect() {
  socket = new WebSocket(await target());
  socket.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
}
function send(method, params = {}) {
  const id = nextId++;
  socket.send(JSON.stringify({ id, method, params }));
  return within(20_000, new Promise((resolve) => pending.set(id, resolve)), method).finally(() => pending.delete(id));
}
async function evaluate(expression) {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 300));
  return res.result?.result?.value;
}
/** Navigating reloads the page and drops the socket: reconnect after. */
async function go(url) {
  try { await evaluate(`location.href = ${JSON.stringify(url)}`); } catch { /* the page went away mid-call */ }
  try { socket.close(); } catch { /* already closed */ }
  await sleep(4500);
  front();
  await within(150_000, connect(), "reconnecting");
  await settle();
}

/** Waits until the page has loaded what it fetches (no new request for 3 s, 25 s at most). */
async function settle() {
  let last = -1;
  let still = 0;
  for (let i = 0; i < 50 && still < 6; i++) {
    await sleep(500);
    let count = last;
    try {
      count = await evaluate("performance.getEntriesByType('resource').length + (document.readyState === 'complete' ? 0 : 100000)");
    } catch {
      /* mid-navigation */
    }
    still = count === last ? still + 1 : 0;
    last = count;
  }
  await sleep(1500);
}

async function seed(design) {
  await evaluate(`(() => {
    localStorage.setItem("noor_store_v1", JSON.stringify({ state: { onboardingDone: true, prefs: { designMode: ${JSON.stringify(design)}, theme: "forest" } }, version: 40 }));
    localStorage.setItem("athar_design_switch_seen", "1");
    localStorage.setItem("athar_first_run_permissions_v1", "done");
    localStorage.setItem("noor_swipe_hint_shown", "1");
    return true;
  })()`);
}

await connect();
const zoom = await evaluate(`({ css: getComputedStyle(document.documentElement).getPropertyValue("--text-zoom"), native: window.AtharText ? window.AtharText.zoom() : null, system: window.AtharText ? window.AtharText.system() : null, width: innerWidth, height: innerHeight })`);
console.log("text zoom and screen:", JSON.stringify(zoom));
const report = { zoom, screens: [] };
let design = null;
for (const [want, route] of SCREENS) {
  if (!alive()) {
    console.log("The phone stopped answering: the screens left are not checked.");
    report.stoppedAt = route;
    break;
  }
  let found;
  try {
    if (want !== design) {
      await seed(want);
      design = want;
    }
    await go(`${ORIGIN}${route}`);
    found = await evaluate(`(${detect.toString()})()`);
  } catch (error) {
    // One screen that hangs or fails does not stop the others.
    found = { error: String(error).slice(0, 200) };
    design = null;
    try { await within(150_000, connect(), "reconnecting"); } catch { /* the next screen tries again */ }
  }
  const name = `${want}${route.replace(/[^a-z0-9]+/gi, "_")}`;
  try {
    front();
    writeFileSync(`${out}/${name}.png`, adb("exec-out", "screencap", "-p"));
  } catch (error) {
    console.log(`  (no screenshot: ${String(error).slice(0, 120)})`);
  }
  const counts = Object.fromEntries(Object.entries(found).map(([k, v]) => [k, Array.isArray(v) ? v.length : v]));
  console.log(`${want.padEnd(8)} ${route.padEnd(22)} ${JSON.stringify(counts)}`);
  report.screens.push({ design: want, route, ...found });
  // Written after every screen, so a run cut short still leaves its report.
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
}
// The phone's own text selection over the page: its menu and handles must
// show the phone's colours, never a block of the app's green behind them.
try {
  const box = await evaluate(`(() => {
    const field = document.createElement("input");
    field.id = "selection-check";
    field.value = "سبحان الله وبحمده";
    field.style.cssText = "position:fixed;top:30%;left:10%;width:80%;height:56px;z-index:99999;font-size:22px;background:#fff;color:#000;border:1px solid #888";
    document.body.appendChild(field);
    const r = field.getBoundingClientRect();
    return { x: (r.left + r.width / 2) * devicePixelRatio, y: (r.top + r.height / 2) * devicePixelRatio };
  })()`);
  front();
  const [x, y] = [String(Math.round(box.x)), String(Math.round(box.y))];
  // A tap to focus the box, then a long press on a word: it is selected and the selection menu opens.
  adb("shell", "input", "tap", x, y);
  execFileSync("sleep", ["2"]);
  adb("shell", "input", "swipe", x, y, x, y, "1800");
  execFileSync("sleep", ["3"]);
  writeFileSync(`${out}/selection.png`, adb("exec-out", "screencap", "-p"));
  console.log("selection menu photographed");
} catch (error) {
  console.log(`  (no selection picture: ${String(error).slice(0, 120)})`);
}
// A drop-down list opens as the phone's own list (a Material dialog with one choice).
try {
  adb("shell", "input", "keyevent", "KEYCODE_BACK");
  await go(`${ORIGIN}/quran/tafsir`);
  await evaluate(`new Promise((done) => setTimeout(done, 2500))`);
  await evaluate(`(() => { const b = document.querySelector('[aria-label="السورة"]'); b?.scrollIntoView({ block: "center" }); b?.click(); return !!b; })()`);
  execFileSync("sleep", ["3"]);
  writeFileSync(`${out}/list.png`, adb("exec-out", "screencap", "-p"));
  console.log("drop-down list photographed");
  adb("shell", "input", "keyevent", "KEYCODE_BACK");
} catch (error) {
  console.log(`  (no list picture: ${String(error).slice(0, 120)})`);
}
try { socket.close(); } catch { /* already closed */ }
// A screen left unchecked fails the run, so it is seen.
const unchecked = SCREENS.length - report.screens.filter((screen) => !screen.error).length;
if (unchecked) {
  console.log(`${unchecked} of ${SCREENS.length} screens not checked`);
  process.exitCode = 1;
}
