/**
 * The rights of each part of the iPhone app, as its .entitlements file asks for
 * them: the App Group through which the widgets, the share sheet and the watch
 * reach the app, and the app's own (Sign in with Apple, links to athark.org,
 * timely alerts).
 *
 * The archive is built unsigned, and Apple's export gives a part only the rights
 * its archive already carries. So every part used to go out with none: nothing
 * shows on a simulator, and on a real iPhone the widgets get nothing to show.
 *
 *   node tools/scripts/ios-rights.mjs give  <App.app in the archive>
 *   node tools/scripts/ios-rights.mjs check <App.app out of the signed .ipa>
 *
 * `check` ends with an error when a right is missing, so that such a build is
 * never sent. Both need a Mac (codesign, plutil).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../ios/App");

/** Every folder inside `dir` whose name ends with one of these, the innermost first. */
export function inside(dir, endings) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const at = path.join(dir, entry.name);
    found.push(...inside(at, endings));
    if (endings.some((e) => entry.name.endsWith(e))) found.push(at);
  }
  return found;
}
/** The app and all it carries that runs by itself: what is inside comes before what holds it. */
export const partsOf = (app) => [...inside(app, [".appex", ".app"]), app];
/** Where a part's rights are written: ios/App/AtharShare/AtharShare.entitlements for AtharShare.appex. */
export const rightsFile = (part, project = PROJECT) => {
  const name = path.basename(part).replace(/\.\w+$/, "");
  return path.join(project, name, `${name}.entitlements`);
};

/** What was asked for and is not there. A list must hold all that was asked for, and may hold more. */
export function missing(asked, given) {
  return Object.entries(asked).filter(([key, value]) => {
    const there = given[key];
    return Array.isArray(value) ? !(Array.isArray(there) && value.every((v) => there.includes(v))) : there !== value;
  }).map(([key, value]) => (Array.isArray(value) ? `${key} (${value.filter((v) => !(given[key] ?? []).includes?.(v)).join(", ")})` : key));
}

const run = (command, args, input) => execFileSync(command, args, { encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"] });
const json = (xml) => (xml.trim() ? JSON.parse(run("plutil", ["-convert", "json", "-o", "-", "-"], xml)) : {});

function give(app) {
  // An outer signature covers what is inside, so the inner ones come first.
  for (const framework of inside(app, [".framework"])) run("codesign", ["--force", "--sign", "-", framework]);
  for (const part of partsOf(app)) {
    run("codesign", ["--force", "--sign", "-", "--generate-entitlement-der", "--entitlements", rightsFile(part), part]);
    console.log(`${path.basename(part)}: ${Object.keys(json(fs.readFileSync(rightsFile(part), "utf8"))).join(", ")}`);
  }
}

function check(app) {
  let bad = 0;
  for (const part of partsOf(app)) {
    const name = path.basename(part), lost = missing(json(fs.readFileSync(rightsFile(part), "utf8")), json(run("codesign", ["-d", "--entitlements", "-", "--xml", part])));
    if (lost.length) { bad++; console.log(`::error title=${name} has lost rights::${lost.join("; ")}. See the App ID at developer.apple.com, under Identifiers.`); } else console.log(`${name}: all its rights are there`);
  }
  if (bad) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , what, app] = process.argv;
  if (!app || !fs.existsSync(app) || !["give", "check"].includes(what)) { console.error("ios-rights.mjs give|check <App.app>"); process.exit(1); }
  (what === "give" ? give : check)(path.resolve(app));
}
