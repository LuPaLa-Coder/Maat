import { describe, expect, it } from "vitest";
import { maat } from "./helpers.js";

describe("fixture Nexum", () => {
  it("AC-03 ogni REQ-01…REQ-10 è segnalato fuori schema; lo schema REQ-<sez>-<n> non produce nulla", async () => {
    const r = await maat(["lint", "--config", "test/fixtures/nexum/maat.config.yml"], process.cwd());
    const flagged = new Set(
      r.out.split("\n").filter((l) => l.includes("MAAT-L003")).map((l) => /ID (REQ-\d+) /.exec(l)?.[1]).filter((id) => id !== undefined),
    );
    const expected = Array.from({ length: 10 }, (_, i) => `REQ-${String(i + 1).padStart(2, "0")}`);
    expect([...flagged].sort()).toEqual(expected);
    expect(r.out).not.toContain("REQ-<");
    expect(r.out).not.toMatch(/AC-23-01.*MAAT-L003/);
    expect(r.code).toBe(1);
  });
});
