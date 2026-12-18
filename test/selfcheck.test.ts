import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { maat } from "./helpers.js";

describe("collaudo su sé stessa", () => {
  it("AC-08 maat lint sul repository stesso esce con 0", async () => {
    const r = await maat(["lint", "--config", resolve("maat.config.yml")], process.cwd());
    expect(r.out).not.toContain(": error ");
    expect(r.code).toBe(0);
  });
});
