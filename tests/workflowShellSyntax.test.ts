/**
 * Every shell step in the GitHub workflows parses (`bash -n`). The weekly video
 * sync failed for two weeks on a step bash could not even read: an apostrophe
 * inside "${SUMMARY:-…}" (bash takes it for a quote), and nothing caught it
 * until the schedule ran.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type Step = { name?: string; run?: string; shell?: string };
type Workflow = { jobs?: Record<string, { steps?: Step[]; defaults?: { run?: { shell?: string } } }>; defaults?: { run?: { shell?: string } } };

const files = readdirSync(".github/workflows").filter((f) => /\.ya?ml$/.test(f));
const steps = files.flatMap((file) => {
  const wf = parse(readFileSync(`.github/workflows/${file}`, "utf8")) as Workflow;
  return Object.entries(wf.jobs ?? {}).flatMap(([job, j]) =>
    (j.steps ?? [])
      .filter((s) => s.run && (s.shell ?? j.defaults?.run?.shell ?? wf.defaults?.run?.shell ?? "bash").startsWith("bash"))
      .map((s) => ({ where: `${file} › ${job} › ${s.name ?? "(unnamed)"}`, run: s.run! })),
  );
});

describe("workflow shell steps", () => {
  it("are found", () => {
    expect(steps.length).toBeGreaterThan(40);
  });

  it.each(steps.map((s) => [s.where, s.run] as const))("%s parses with bash -n", (_where, run) => {
    const result = spawnSync("bash", ["-n"], { input: run, encoding: "utf8" });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });
});
