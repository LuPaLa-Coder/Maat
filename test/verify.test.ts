import { describe, expect, it } from "vitest";
import { junit, makeProject, maat, testcase } from "./helpers.js";

const SPEC_STATES = [
  "| ID | Decisione | Stato |",
  "|----|-----------|-------|",
  "| DEC-01 | Esclusione. Esclude: AC-06 | approvata |",
  "| DEC-02 | Non ancora valida. Esclude: AC-07 | proposta |",
  "",
  "AC-01 — Passato",
  "AC-02 — Passato e fallito",
  "AC-03 — Solo skipped",
  "AC-04 — Nessun test",
  "AC-05 — Soglia",
  "Then: `DA_DETERMINARE` in codice non conta, ma qui sì: TBD.",
  "",
  "AC-06 — Escluso",
  "AC-07 — Esclusione solo proposta",
].join("\n");

const RESULTS = junit(
  testcase("AC-01 ok"),
  testcase("AC-02 ok"),
  testcase("AC-02 ko", "failed"),
  testcase("AC-03 skip", "skipped"),
  testcase("AC-05 ok"),
  testcase("AC-06 ok"),
);

interface Report {
  gate: string;
  criteria: { id: string; state: string; origin: string | null; reason: string; inScope: boolean }[];
  summary: Record<string, number>;
}

describe("verify", () => {
  it("AC-04 sei casi, sei stati nell'ordine atteso", async () => {
    const dir = makeProject({ "spec.md": SPEC_STATES.replace("AC-07 — Esclusione solo proposta", ""), "results/r.xml": RESULTS });
    const r = await maat(["verify", "--format", "json"], dir);
    const report = JSON.parse(r.out) as Report;
    expect(report.criteria.map((c) => [c.id, c.state, c.origin])).toEqual([
      ["AC-01", "SUPERATO", "auto"],
      ["AC-02", "FALLITO", null],
      ["AC-03", "NON_ESEGUITO", null],
      ["AC-04", "NON_ESEGUITO", null],
      ["AC-05", "NON_ESEGUITO", null],
      ["AC-06", "NON_APPLICABILE", null],
    ]);
    expect(report.criteria.map((c) => c.reason)).toEqual([
      "1 test superato",
      "1 test fallito",
      "test solo saltati",
      "nessun test lo copre",
      "soglia da determinare",
      "escluso da DEC-01",
    ]);
  });

  it("REQ-13 una DEC non approvata non esclude", async () => {
    const dir = makeProject({ "spec.md": SPEC_STATES, "results/r.xml": RESULTS });
    const report = JSON.parse((await maat(["verify", "--format", "json"], dir)).out) as Report;
    expect(report.criteria.find((c) => c.id === "AC-07")?.state).toBe("NON_ESEGUITO");
  });

  const SPEC_GATE = "AC-01 — Uno\nFase: F1.\n\nAC-02 — Due\nFase: F2.\n";

  it("AC-05 exit 0 con --phase F1, 1 con --phase F2, 2 con JUnit troncato", async () => {
    const dir = makeProject({ "spec.md": SPEC_GATE, "results/r.xml": junit(testcase("AC-01 ok")) });
    expect((await maat(["verify", "--phase", "F1"], dir)).code).toBe(0);
    expect((await maat(["verify", "--phase", "F2"], dir)).code).toBe(1);
    const bad = makeProject({ "spec.md": SPEC_GATE, "results/r.xml": "<testsuites><testsuite>" });
    const r = await maat(["verify"], bad);
    expect(r.code).toBe(2);
    expect(r.err).toContain("results/r.xml");
  });

  it("REQ-14 i criteri di fasi successive risultano fuori perimetro", async () => {
    const dir = makeProject({ "spec.md": SPEC_GATE, "results/r.xml": junit(testcase("AC-01 ok")) });
    const report = JSON.parse((await maat(["verify", "--phase", "F1", "--format", "json"], dir)).out) as Report;
    expect(report.criteria.map((c) => [c.id, c.inScope])).toEqual([["AC-01", true], ["AC-02", false]]);
    expect(report.summary).toEqual({ SUPERATO: 1, FALLITO: 0, NON_ESEGUITO: 0, NON_APPLICABILE: 0 });
  });

  it("AC-05 fase sconosciuta: exit 2", async () => {
    const dir = makeProject({ "spec.md": SPEC_GATE, "results/r.xml": junit() });
    expect((await maat(["verify", "--phase", "F9"], dir)).code).toBe(2);
  });

  it("REQ-15 nessun file JUnit: tutti NON_ESEGUITO, exit 1", async () => {
    const dir = makeProject({ "spec.md": SPEC_GATE });
    const r = await maat(["verify"], dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("nessun test lo copre");
  });

  it("REQ-16 report Markdown e --out", async () => {
    const dir = makeProject({ "spec.md": SPEC_GATE, "results/r.xml": junit(testcase("AC-01 ok")) });
    const r = await maat(["verify", "--phase", "F1", "--out", "r.md"], dir);
    expect(r.out).toBe("");
    const { readFileSync } = await import("node:fs");
    const md = readFileSync(`${dir}/r.md`, "utf8");
    expect(md).toContain("| AC-01 | F1 | dentro | SUPERATO (auto) | 1 test superato |");
    expect(md).toContain("| AC-02 | F2 | fuori | NON_ESEGUITO | nessun test lo copre |");
  });
});
