import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { junit, makeProject, maat, testcase } from "./helpers.js";

const SPEC = "REQ-01 — Uno\n\nAC-01 — Primo\nRiferimenti: REQ-01. Fase: F1.\n\nAC-02 — Secondo\n";

function cli(args: string[], cwd: string): { code: number; out: string } {
  if (!existsSync("dist/cli.js")) throw new Error("dist/cli.js mancante: esegui `npm run build` (o `npm test`)");
  try {
    return { code: 0, out: execFileSync("node", [join(process.cwd(), "dist/cli.js"), ...args], { cwd, encoding: "utf8" }) };
  } catch (e) {
    const err = e as { status: number; stdout: string };
    return { code: err.status, out: err.stdout };
  }
}

describe("manifest", () => {
  it("REQ-17 manifest canonico: chiavi ordinate, ID ordinati, newline finale", async () => {
    const dir = makeProject({ "spec.md": SPEC, "results/r.xml": junit(testcase("AC-01 ok")) });
    expect((await maat(["manifest"], dir)).code).toBe(0);
    const text = readFileSync(join(dir, "maat.manifest.json"), "utf8");
    expect(text.endsWith("}\n")).toBe(true);
    const m = JSON.parse(text) as { definitions: { id: string }[]; coverage: Record<string, string[]> };
    expect(m.definitions.map((d) => d.id)).toEqual(["AC-01", "AC-02", "REQ-01"]);
    expect(m.coverage).toEqual({ "AC-01": ["suite::AC-01 ok"], "AC-02": [] });
    expect(text).not.toMatch(/\/Users|\/tmp|\/var\//);
  });

  it("AC-07 rimuovendo l'unico test che copre un criterio: segnalazione ed exit 1", async () => {
    const dir = makeProject({ "spec.md": SPEC, "results/r.xml": junit(testcase("AC-01 ok")) });
    await maat(["manifest"], dir);
    expect((await maat(["manifest", "--check"], dir)).code).toBe(0);
    writeFileSync(join(dir, "results/r.xml"), junit(), "utf8");
    const r = await maat(["manifest", "--check"], dir);
    expect(r.out).toContain("AC-01: test rimosso dalla copertura: suite::AC-01 ok");
    expect(r.out).toContain("AC-01: criterio non più coperto");
    expect(r.code).toBe(1);
  });

  it("AC-19 test rinominato: segnalato come tale, exit 1", async () => {
    const dir = makeProject({ "spec.md": SPEC, "results/r.xml": junit(testcase("AC-01 a"), testcase("AC-01 b")) });
    await maat(["manifest"], dir);
    writeFileSync(join(dir, "results/r.xml"), junit(testcase("AC-01 a"), testcase("AC-01 c")), "utf8");
    const r = await maat(["manifest", "--check"], dir);
    expect(r.out).toContain("AC-01: test rinominato o sostituito: suite::AC-01 b");
    expect(r.out).not.toContain("rimosso dalla copertura");
    expect(r.code).toBe(1);
  });

  it("AC-19 test perso: resta rimosso anche se il criterio è ancora coperto", async () => {
    const dir = makeProject({ "spec.md": SPEC, "results/r.xml": junit(testcase("AC-01 a"), testcase("AC-01 b")) });
    await maat(["manifest"], dir);
    writeFileSync(join(dir, "results/r.xml"), junit(testcase("AC-01 a")), "utf8");
    const r = await maat(["manifest", "--check"], dir);
    expect(r.out).toContain("AC-01: test rimosso dalla copertura: suite::AC-01 b");
    expect(r.out).not.toContain("rinominato");
    expect(r.code).toBe(1);
  });

  it("AC-19 due test spariti e uno solo nuovo: non è una rinomina", async () => {
    const dir = makeProject({ "spec.md": SPEC, "results/r.xml": junit(testcase("AC-01 a"), testcase("AC-01 b")) });
    await maat(["manifest"], dir);
    writeFileSync(join(dir, "results/r.xml"), junit(testcase("AC-01 c")), "utf8");
    const r = await maat(["manifest", "--check"], dir);
    expect(r.out).toContain("rimosso dalla copertura: suite::AC-01 a");
    expect(r.out).toContain("rimosso dalla copertura: suite::AC-01 b");
  });

  it("AC-20 risultati più vecchi dei sorgenti di test: avviso, stesso exit code e stesso manifest", async () => {
    const dir = makeProject({ "spec.md": SPEC, "results/r.xml": junit(testcase("AC-01 ok")), "tests/a.txt": "// AC-01\n" });
    const set = (rel: string, seconds: number): void => utimesSync(join(dir, rel), seconds, seconds);
    set("results/r.xml", 1000);
    set("tests/a.txt", 2000);
    const old = await maat(["manifest"], dir);
    const before = readFileSync(join(dir, "maat.manifest.json"));
    expect(old.err).toContain("results/r.xml");
    expect(old.err).toContain("tests/a.txt");
    expect(old.code).toBe(0);
    set("results/r.xml", 3000);
    const fresh = await maat(["manifest"], dir);
    expect(fresh.err).toBe("");
    expect(fresh.code).toBe(0);
    expect(readFileSync(join(dir, "maat.manifest.json")).equals(before)).toBe(true);
  });

  it("AC-07 ID spariti dalla spec sono segnalati", async () => {
    const dir = makeProject({ "spec.md": SPEC, "results/r.xml": junit() });
    await maat(["manifest"], dir);
    writeFileSync(join(dir, "spec.md"), "AC-01 — Primo\n", "utf8");
    const r = await maat(["manifest", "--check"], dir);
    expect(r.out).toContain("REQ-01: ID definito in precedenza non più presente");
    expect(r.code).toBe(1);
  });

  it("REQ-18 manifest mancante o non valido: exit 2", async () => {
    const dir = makeProject({ "spec.md": SPEC, "results/r.xml": junit() });
    expect((await maat(["manifest", "--check"], dir)).code).toBe(2);
    writeFileSync(join(dir, "maat.manifest.json"), "{non json", "utf8");
    expect((await maat(["manifest", "--check"], dir)).code).toBe(2);
  });

  it("AC-15 REQ-19 maat.exceptions.yml con chiavi diverse: exit 2", async () => {
    const dir = makeProject({ "spec.md": SPEC, "results/r.xml": junit(), "maat.exceptions.yml": "altro: 1\n" });
    const r = await maat(["manifest"], dir);
    expect(r.code).toBe(2);
    expect(r.err).toContain("maat.exceptions.yml: altro: chiave sconosciuta");
  });

  it("AC-15 REQ-19 le exceptions finiscono nel manifest", async () => {
    const dir = makeProject({
      "spec.md": SPEC,
      "results/r.xml": junit(),
      "maat.exceptions.yml": "ids: [{ id: REQ-99, description: x }]\nmanual: [{ id: AC-02, reason: y }]\nowners: { AC-01: Paolo }\n",
    });
    await maat(["manifest"], dir);
    const m = JSON.parse(readFileSync(join(dir, "maat.manifest.json"), "utf8")) as { exceptions: unknown };
    expect(m.exceptions).toEqual({
      ids: [{ id: "REQ-99", description: "x" }],
      manual: [{ id: "AC-02", reason: "y" }],
      owners: { "AC-01": "Paolo" },
    });
  });

  it("AC-01 verify e manifest in processi distinti: output identici byte per byte", () => {
    const dir = makeProject({ "spec.md": SPEC, "results/r.xml": junit(testcase("AC-01 ok")) });
    const v1 = cli(["verify", "--format", "json"], dir);
    const v2 = cli(["verify", "--format", "json"], dir);
    expect(v1.out).toBe(v2.out);
    cli(["manifest"], dir);
    const m1 = readFileSync(join(dir, "maat.manifest.json"));
    cli(["manifest"], dir);
    const m2 = readFileSync(join(dir, "maat.manifest.json"));
    expect(m1.equals(m2)).toBe(true);
  });

  it("AC-01 nessuna richiesta di rete: il sorgente non usa moduli di rete", () => {
    const files: string[] = [];
    const walk = (d: string): void => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith(".ts")) files.push(p);
      }
    };
    walk("src");
    const src = files.map((f) => readFileSync(f, "utf8")).join("\n");
    expect(src).not.toMatch(/node:(http|https|http2|net|dns|tls|dgram)|\bfetch\(|XMLHttpRequest|Date\.now|Math\.random|new Date\(/);
  });
});
