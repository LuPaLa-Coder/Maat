import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CONFIG_TEMPLATE, loadConfig, parseConfig } from "../src/config.js";
import { MaatError } from "../src/errors.js";
import { BASE_CONFIG, makeProject, maat } from "./helpers.js";

function configError(text: string): string {
  try {
    parseConfig(text, "maat.config.yml");
  } catch (e) {
    if (e instanceof MaatError) {
      expect(e.exitCode).toBe(2);
      return e.message;
    }
    throw e;
  }
  throw new Error("errore atteso");
}

describe("config", () => {
  it("AC-13 REQ-01 accetta una configurazione valida", () => {
    const c = parseConfig(BASE_CONFIG, "x");
    expect(c.prefixes.map((p) => p.name)).toEqual(["AC", "DEC", "OBJ", "REQ"]);
    expect(c.undeterminedMarkers).toEqual(["DA_DETERMINARE", "TBD"]);
  });

  it("AC-05 config con chiave sconosciuta: messaggio con chiave e motivo, exit 2", async () => {
    expect(configError(`${BASE_CONFIG}pippo: 1\n`)).toBe("config: pippo: chiave sconosciuta");
    const dir = makeProject({ "maat.config.yml": `${BASE_CONFIG}pippo: 1\n`, "spec.md": "" });
    const r = await maat(["lint"], dir);
    expect(r.code).toBe(2);
    expect(r.err).toContain("config: pippo: chiave sconosciuta");
  });

  it("AC-05 config con regex non compilabile: exit 2", () => {
    const bad = BASE_CONFIG.replace("'^AC-\\d{2}$'", "'(['");
    expect(configError(bad)).toMatch(/^config: prefixes\.AC\.pattern: regex non compilabile/);
  });

  it("AC-05 config senza prefisso criterion: exit 2", () => {
    const bad = BASE_CONFIG.replace("role: criterion", "role: other");
    expect(configError(bad)).toBe("config: prefixes: serve almeno un prefisso con role: criterion");
  });

  it.each([
    ["{ mode: review, branch: main, approvers: [a@example.com] }", "approval.approvers"],
    ["{ mode: signed, branch: main }", "approval.branch"],
    ["{ mode: review, branch: '--x' }", "approval.branch"],
  ])("REQ-26 approval %s: exit 2", (approval, key) => {
    expect(configError(`${BASE_CONFIG}approval: ${approval}\n`)).toContain(key);
  });

  it.each([
    ["", { mode: "review", branch: "main" }],
    ["approval: { mode: review }\n", { mode: "review", branch: "main" }],
    ["approval: { branch: master }\n", { mode: "review", branch: "master" }],
    ["approval: { mode: signed, approvers: [] }\n", { mode: "signed", approvers: [] }],
    ["approval: { approvers: ['SHA256:x'] }\n", { mode: "signed", approvers: ["SHA256:x"] }],
  ])("REQ-26 approvazione predefinita con %j", (text, expected) => {
    expect(parseConfig(`${BASE_CONFIG}${text}`, "x").approval).toEqual(expected);
  });

  it("REQ-26 la configurazione creata da init usa review su main", () => {
    expect(parseConfig(CONFIG_TEMPLATE, "x").approval).toEqual({ mode: "review", branch: "main" });
  });

  it("AC-05 config mancante: exit 2", async () => {
    const dir = makeProject({});
    const r = await maat(["lint", "--config", "non-esiste.yml"], dir);
    expect(r.code).toBe(2);
  });

  it("AC-13 REQ-01 --config legge il percorso indicato", async () => {
    const dir = makeProject({ "maat.config.yml": "version: 9\n", "altra.yml": BASE_CONFIG, "spec.md": "AC-01 — Uno\n" });
    expect((await maat(["lint"], dir)).code).toBe(2);
    expect((await maat(["lint", "--config", "altra.yml"], dir)).code).toBe(0);
  });

  it("AC-13 REQ-02 init crea il file e non lo sovrascrive senza --force", async () => {
    const dir = makeProject({});
    const target = join(dir, "nuova.yml");
    expect((await maat(["init", "--config", "nuova.yml"], dir)).code).toBe(0);
    expect(existsSync(target)).toBe(true);
    expect(readFileSync(target, "utf8")).toBe(CONFIG_TEMPLATE);
    expect((await maat(["init", "--config", "nuova.yml"], dir)).code).toBe(2);
    expect((await maat(["init", "--config", "nuova.yml", "--force"], dir)).code).toBe(0);
  });

  it("AC-13 REQ-02 il template di init è una configurazione valida", async () => {
    const dir = makeProject({});
    await maat(["init", "--config", "t.yml"], dir);
    expect(() => loadConfig(join(dir, "t.yml"))).not.toThrow();
  });
});
