import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("template agenti", () => {
  const text = readFileSync("templates/AGENTS.md", "utf8");

  it("REQ-23 impone lint prima, verify prima di completare, divieto con exit ≠ 0", () => {
    expect(text).toContain("npx maat lint");
    expect(text).toMatch(/npx maat verify --phase <F>/);
    expect(text).toMatch(/Non dichiarare mai il lavoro completato se `verify` esce con codice diverso da 0/);
    expect(text).toContain("Non modificare `maat.manifest.json` a mano");
  });
});
