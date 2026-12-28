import { readFileSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { junit, maat, makeProject, testcase } from "./helpers.js";

const OK = junit(testcase("AC-01 ok"));

function age(dir: string, times: Record<string, number>): void {
  for (const [rel, seconds] of Object.entries(times)) utimesSync(join(dir, rel), seconds, seconds);
}

describe("nessun verde a vuoto", () => {
  it("AC-21 spec senza criteri riconosciuti: lint esce con 1, verify con 2", async () => {
    const dir = makeProject({ "spec.md": "# Titolo\n\n`AC-01` — tra backtick\n", "results/r.xml": OK });
    const l = await maat(["lint"], dir);
    expect(l.out).toContain("spec.md:1: error MAAT-L006 nessun criterio riconosciuto");
    expect(l.code).toBe(1);
    const v = await maat(["verify"], dir);
    expect(v.err).toContain("nessun criterio riconosciuto");
    expect(v.out).toBe("");
    expect(v.code).toBe(2);
  });

  it("AC-21 perimetro vuoto: nota nel report", async () => {
    const dir = makeProject({ "spec.md": "AC-01 — Uno\nFase: F2.\n", "results/r.xml": OK });
    expect((await maat(["verify", "--phase", "F1"], dir)).out).toContain("Nota: nessun criterio nel perimetro della fase F1");
    expect((await maat(["verify", "--phase", "F2"], dir)).out).not.toContain("Nota:");
  });

  it("AC-22 fase non configurata: errore di lint e verify anche senza --phase", async () => {
    const dir = makeProject({ "spec.md": "# T\n\nAC-01 — Uno\nFase: F7.\n", "results/r.xml": OK });
    const l = await maat(["lint"], dir);
    expect(l.out).toContain("spec.md:3: error MAAT-L007 criterio AC-01 con fase F7 non configurata (fasi: F1, F2)");
    expect(l.code).toBe(1);
    const v = await maat(["verify"], dir);
    expect(v.err).toContain("fase sconosciuta F7");
    expect(v.code).toBe(2);
  });
});

describe("avvisi di verify", () => {
  const files = { "spec.md": "AC-01 — Uno\n", "results/r.xml": OK, "tests/a.txt": "AC-01" };

  it.each([
    ["della spec", "spec.md", { "results/r.xml": 1000, "tests/a.txt": 900, "spec.md": 2000 }],
    ["dei sorgenti di test", "tests/a.txt", { "results/r.xml": 1000, "spec.md": 900, "tests/a.txt": 2000 }],
  ])("AC-23 risultati più vecchi %s: avviso, exit invariato", async (_nome, newer, times) => {
    const dir = makeProject(files);
    age(dir, times);
    const r = await maat(["verify"], dir);
    expect(r.err).toContain(`results/r.xml è più vecchio di ${newer}`);
    expect(r.code).toBe(0);
    age(dir, { "results/r.xml": 3000 });
    const fresh = await maat(["verify"], dir);
    expect(fresh.err).toBe("");
    expect(fresh.out).toBe(r.out);
  });

  it("AC-23 il manifest non dipende dalla data della spec", async () => {
    const dir = makeProject(files);
    age(dir, { "results/r.xml": 1000, "tests/a.txt": 900, "spec.md": 2000 });
    expect((await maat(["manifest"], dir)).err).toBe("");
  });

  it("AC-23 test che cita un criterio non definito: nota con l'ID, exit invariato", async () => {
    const results = junit(testcase("AC-01 ok"), testcase("AC-09 refuso"), testcase("AC-09 bis"), testcase("AC-08 noto"));
    const dir = makeProject({ ...files, "results/r.xml": results, "maat.exceptions.yml": "ids: [{ id: AC-08 }]\n" });
    const r = await maat(["verify"], dir);
    expect(r.out).toContain("Nota: 2 test citano criteri non definiti nella spec: AC-09");
    expect(r.out).not.toContain("AC-08");
    expect(r.code).toBe(0);
  });
});

describe("uso della riga di comando", () => {
  it("--version stampa la versione di package.json", async () => {
    const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
    expect((await maat(["--version"], process.cwd())).out).toBe(`${version}\n`);
  });

  it.each([
    [["lint", "--in-review"], "--in-review"],
    [["manifest", "--phase", "F1"], "--phase"],
    [["verify", "--force"], "--force"],
    [["verify", "F1"], "F1"],
    [["attest", "AC-01", "AC-02"], "AC-02"],
  ])("AC-24 %j: exit 2", async (args, culprit) => {
    const r = await maat(args, makeProject({ "spec.md": "AC-01 — Uno\n", "results/r.xml": OK }));
    expect(r.code).toBe(2);
    expect(r.err).toContain(`uso errato: ${culprit}`);
  });
});
