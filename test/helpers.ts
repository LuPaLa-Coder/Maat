import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { run } from "../src/cli.js";

export const BASE_CONFIG = `version: 1
specs: [spec.md]
results: { junit: ["results/*.xml"] }
tests: { sources: ["tests/*.txt"] }
phases: [F1, F2]
prefixes:
  OBJ: { role: objective,   pattern: '^OBJ-\\d{2}$' }
  DEC: { role: decision,    pattern: '^DEC-\\d{2}$' }
  REQ: { role: requirement, pattern: '^REQ-\\d{2}$' }
  AC:  { role: criterion,   pattern: '^AC-\\d{2}$' }
`;

export function makeProject(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "maat-"));
  const all: Record<string, string> = { "maat.config.yml": BASE_CONFIG, ...files };
  for (const [name, content] of Object.entries(all)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content, "utf8");
  }
  return dir;
}

export function copyFixture(from: string, dir: string, to: string): void {
  mkdirSync(dirname(join(dir, to)), { recursive: true });
  cpSync(from, join(dir, to));
}

export async function maat(args: string[], cwd: string): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const code = await run(args, { cwd, stdout: (s) => (out += s), stderr: (s) => (err += s) });
  return { code, out, err };
}

export function testcase(name: string, status: "passed" | "failed" | "skipped" = "passed", classname = "suite"): string {
  const body = status === "failed" ? '<failure message="boom"/>' : status === "skipped" ? "<skipped/>" : "";
  return `<testcase classname="${classname}" name="${name}" time="0.01">${body}</testcase>`;
}

export function junit(...cases: string[]): string {
  return `<?xml version="1.0"?>\n<testsuites><testsuite name="suite" tests="${cases.length}">${cases.join("")}</testsuite></testsuites>\n`;
}
