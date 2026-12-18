import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MaatError } from "../src/errors.js";
import { parseJunit } from "../src/junit.js";
import { copyFixture, makeProject, maat } from "./helpers.js";

const SPEC = "AC-01 — Passa\nFase: F1.\n\nAC-02 — Fallisce\nFase: F1.\n\nAC-03 — Saltato\nFase: F1.\n";
const EXPECTED = ["SUPERATO (auto)", "FALLITO", "NON_ESEGUITO"];

describe("junit", () => {
  for (const framework of ["xunit", "pytest", "jest", "go"]) {
    it(`AC-06 ${framework}: stessi stati degli altri framework`, async () => {
      const dir = makeProject({ "spec.md": SPEC });
      copyFixture(`test/fixtures/junit/${framework}.xml`, dir, "results/r.xml");
      const r = await maat(["verify", "--format", "json"], dir);
      const report = JSON.parse(r.out) as { criteria: { state: string; origin: string | null }[] };
      const labels = report.criteria.map((c) => (c.origin ? `${c.state} (${c.origin})` : c.state));
      expect(labels).toEqual(EXPECTED);
      expect(r.code).toBe(1);
    });
  }

  it("REQ-10 REQ-11 status e covers da name e maat.covers", () => {
    const xml = readFileSync("test/fixtures/junit/pytest.xml", "utf8");
    const res = parseJunit(xml, "pytest.xml", ["AC"]);
    expect(res.map((t) => [t.id, t.status, t.covers])).toEqual([
      ["tests.test_criteria::test_passa", "passed", ["AC-01"]],
      ["tests.test_criteria::test_fallisce", "failed", ["AC-02"]],
      ["tests.test_criteria::test_saltato", "skipped", ["AC-03"]],
    ]);
  });

  it("REQ-12 AC-05 XML troncato: errore con nome file", () => {
    const xml = readFileSync("test/fixtures/junit/truncated.xml", "utf8");
    expect(() => parseJunit(xml, "truncated.xml", ["AC"])).toThrow(MaatError);
    expect(() => parseJunit(xml, "truncated.xml", ["AC"])).toThrow(/^truncated\.xml: XML non valido/);
  });

  it("REQ-12 radice inattesa è un errore", () => {
    expect(() => parseJunit("<html/>", "x.xml", ["AC"])).toThrow(/radice XML inattesa/);
  });

  it("REQ-10 suite annidate e testsuite come radice", () => {
    const xml = '<testsuite name="a"><testsuite name="b"><testcase classname="c" name="AC-01 x"><error/></testcase></testsuite></testsuite>';
    const res = parseJunit(xml, "x.xml", ["AC"]);
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ status: "failed", covers: ["AC-01"] });
  });
});
