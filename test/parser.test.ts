import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config.js";
import { isCriterion, isDecision } from "../src/spec/model.js";
import { parseSpecs } from "../src/spec/parser.js";
import { BASE_CONFIG } from "./helpers.js";

const config = parseConfig(BASE_CONFIG, "x");
const parse = (content: string) => parseSpecs([{ file: "s.md", content }], config);

describe("parser", () => {
  it("REQ-04 riconosce definizioni in tabella, intestazione, paragrafo ed elenco", () => {
    const m = parse(
      [
        "| ID | Testo |",
        "|----|-------|",
        "| OBJ-01 | obiettivo |",
        "## REQ-01 — Titolo",
        "corpo",
        "REQ-02: paragrafo",
        "- **REQ-03** — elenco",
        "Testo che cita REQ-01 senza definirlo.",
      ].join("\n"),
    );
    expect(m.definitions.map((d) => [d.id, d.role, d.line])).toEqual([
      ["OBJ-01", "objective", 3],
      ["REQ-01", "requirement", 4],
      ["REQ-02", "requirement", 6],
      ["REQ-03", "requirement", 7],
    ]);
  });

  it("AC-02 REQ-05 ignora ID in front-matter, blocchi di codice e codice inline", () => {
    const m = parse(
      [
        "---",
        "ref: REQ-90",
        "---",
        "REQ-01 — vero",
        "```",
        "REQ-91 — nel codice",
        "```",
        "~~~md",
        "REQ-92 — nel codice",
        "~~~",
        "Testo con `REQ-93` inline e REQ-94 fuori.",
      ].join("\n"),
    );
    expect(m.definitions.map((d) => d.id)).toEqual(["REQ-01"]);
    expect(m.references.map((r) => r.id)).toEqual(["REQ-94"]);
    expect(m.references[0]?.line).toBe(11);
  });

  it("AC-14 REQ-06 criterio: fase, riferimenti e marcatore", () => {
    const m = parse(
      [
        "AC-01 — Uno",
        "Riferimenti: REQ-01, DEC-01. Fase: F2.",
        "Then: ok.",
        "",
        "AC-02 — Due",
        "Then: soglia TBD.",
        "",
        "AC-03 — Tre",
        "Then: `DA_DETERMINARE` in codice non conta.",
      ].join("\n"),
    );
    const [a, b, c] = m.definitions.filter(isCriterion);
    expect(a).toMatchObject({ id: "AC-01", phase: "F2", refs: ["DEC-01", "REQ-01"], undetermined: false });
    expect(b).toMatchObject({ phase: "F1", undetermined: true });
    expect(c).toMatchObject({ undetermined: false });
  });

  it("REQ-13 decisione: stato da colonna Stato ed Esclude", () => {
    const m = parse(
      [
        "| ID | Decisione | Stato |",
        "|----|-----------|-------|",
        "| DEC-01 | Esclude: AC-01, AC-02 fase F1, F2 | approvata |",
        "| DEC-02 | Esclude: AC-03 | proposta |",
        "",
        "DEC-03: testo. Stato: approvata. Esclude: AC-04 fase F1.",
      ].join("\n"),
    );
    const [d1, d2, d3] = m.definitions.filter(isDecision);
    expect(d1).toMatchObject({ status: "approvata", excludes: [{ ids: ["AC-01", "AC-02"], phases: ["F1", "F2"] }] });
    expect(d2).toMatchObject({ status: "proposta", excludes: [{ ids: ["AC-03"], phases: [] }] });
    expect(d3).toMatchObject({ status: "approvata", excludes: [{ ids: ["AC-04"], phases: ["F1"] }] });
  });
});
