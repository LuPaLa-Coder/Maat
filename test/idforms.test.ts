import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config.js";
import { BASE_CONFIG, junit, makeProject, maat, testcase } from "./helpers.js";

const SPEC = "AC-01 — Uno\nFase: F1.\n\nAC-02 — Due\nFase: F1.\n";
const WITH_FORMS = BASE_CONFIG.replace('tests: { sources: ["tests/*.txt"] }', "tests: { sources: [\"tests/*.txt\"], id_forms: ['{prefix}{rest}'] }");

interface Report {
  hints: string[];
  criteria: { id: string; state: string }[];
}

const RESULTS = junit(testcase("AC01_rifiuta_input"), testcase("AC02x_non_conta"), testcase("AC022_non_conta"));

describe("convenzioni di nome dei test", () => {
  it("AC-12 senza id_forms: NON_ESEGUITO e nota sull'ID senza trattino", async () => {
    const dir = makeProject({ "spec.md": SPEC, "results/r.xml": RESULTS });
    const report = JSON.parse((await maat(["verify", "--format", "json"], dir)).out) as Report;
    expect(report.criteria.map((c) => c.state)).toEqual(["NON_ESEGUITO", "NON_ESEGUITO"]);
    expect(report.hints).toEqual([
      "2 test citano un ID senza trattino (es. AC01) e non coprono nessun criterio: " +
        "rinominali con il trattino, usa la property maat.covers o configura tests.id_forms",
    ]);
    const md = (await maat(["verify"], dir)).out;
    expect(md).toContain("Nota: 2 test citano un ID senza trattino");
  });

  it("AC-12 con id_forms: SUPERATO (auto) solo per il confine esatto dell'ID", async () => {
    const dir = makeProject({ "maat.config.yml": WITH_FORMS, "spec.md": SPEC, "results/r.xml": RESULTS });
    const report = JSON.parse((await maat(["verify", "--format", "json"], dir)).out) as Report;
    expect(report.criteria.map((c) => [c.id, c.state])).toEqual([
      ["AC-01", "SUPERATO"],
      ["AC-02", "NON_ESEGUITO"],
    ]);
    expect(report.hints).toEqual([
      expect.stringMatching(/^1 test citano un ID senza trattino \(es\. AC022\)/),
    ]);
  });

  it("REQ-25 il lint L004 riconosce i test che citano la forma alternativa", async () => {
    const dir = makeProject({
      "maat.config.yml": WITH_FORMS,
      "spec.md": SPEC,
      "tests/a.txt": "public void AC01_rifiuta_input() {}",
    });
    const r = await maat(["lint"], dir);
    expect(r.out).not.toContain("criterio AC-01 non citato");
    expect(r.out).toContain("criterio AC-02 non citato");
  });

  it("REQ-25 id_forms senza {prefix} e {rest}: configurazione non valida", () => {
    expect(() => parseConfig(BASE_CONFIG.replace('["tests/*.txt"] }', '["tests/*.txt"], id_forms: ["{prefix}"] }'), "x")).toThrow(
      /tests\.id_forms/,
    );
  });
});
