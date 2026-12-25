import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import { BASE_CONFIG, junit, maat, makeProject, testcase } from "./helpers.js";

const HAS_GPG = spawnSync("gpg", ["--version"]).status === 0;
const SPEC = "AC-01 — Verifica manuale\nFase: F1.\n";
const EVIDENCE_DIR = ".maat/evidence";
const ATTEST = [
  "attest", "AC-01", "--build", "1.0.0", "--configuration", "staging", "--dataset", "demo",
  "--at", "2026-01-15T10:30:00Z", "--expected", "200", "--actual", "200", "--log", "logs/run.txt",
];

let keys: string;
let human: string;
let agent: string;

function fingerprint(key: string): string {
  return execFileSync("ssh-keygen", ["-lf", `${key}.pub`], { encoding: "utf8" }).split(" ")[1] ?? "";
}

beforeAll(() => {
  keys = mkdtempSync(join(tmpdir(), "maat-keys-"));
  for (const k of ["human", "agent"]) execFileSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-C", k, "-f", join(keys, k)]);
  human = join(keys, "human");
  agent = join(keys, "agent");
});

interface EvidenceRow { criterion: string; file: string; state: string; reason: string }
interface Report {
  criteria: { id: string; state: string; origin: string | null; reason: string }[];
  evidence: EvidenceRow[];
  hints: string[];
}

function git(dir: string, ...args: string[]): string {
  const base = ["-c", "user.name=Tizio", "-c", "user.email=tizio@example.com", "-c", "commit.gpgsign=false"];
  return execFileSync("git", [...base, ...args], { cwd: dir, encoding: "utf8" }).trim();
}

function commit(dir: string, files: Record<string, string>, key?: string): string {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content, "utf8");
  }
  git(dir, "add", "-A");
  if (key) git(dir, "-c", "gpg.format=ssh", "-c", `user.signingkey=${key}`, "commit", "-q", "-S", "-m", "c");
  else git(dir, "commit", "-q", "-m", "c");
  return git(dir, "rev-parse", "HEAD");
}

function approval(mode: string, approvers: string[]): string {
  return `${BASE_CONFIG}approval: { mode: ${mode}, approvers: ${JSON.stringify(approvers)} }\n`;
}

function repo(config = approval("signed", [fingerprint(human)]), extra: Record<string, string> = {}): string {
  const dir = makeProject({ "maat.config.yml": config, "spec.md": SPEC, "deploy/app.yml": "v: 1\n", "README.md": "uno\n", ...extra });
  git(dir, "init", "-q");
  commit(dir, {});
  return dir;
}

function evidencePath(dir: string): string {
  return `${EVIDENCE_DIR}/${readdirSync(join(dir, EVIDENCE_DIR))[0]}`;
}

function edited(dir: string, changes: Record<string, unknown>): Record<string, string> {
  const path = evidencePath(dir);
  const doc = parse(readFileSync(join(dir, path), "utf8")) as Record<string, unknown>;
  return { [path]: stringify({ ...doc, ...changes }) };
}

async function approved(dir: string, attestArgs: string[] = [], changes: Record<string, unknown> = {}, key: string | undefined = human): Promise<void> {
  expect((await maat([...ATTEST, ...attestArgs], dir)).code).toBe(0);
  commit(dir, edited(dir, { status: "approvata", ...changes }), key);
}

async function report(dir: string): Promise<{ code: number; report: Report }> {
  const r = await maat(["verify", "--format", "json"], dir);
  expect(r.err).toBe("");
  return { code: r.code, report: JSON.parse(r.out) as Report };
}

async function expectRejected(dir: string, state: string, reason: string): Promise<void> {
  const { code, report: r } = await report(dir);
  expect(r.evidence).toHaveLength(1);
  expect(r.evidence[0]).toMatchObject({ criterion: "AC-01", state });
  expect(r.evidence[0]?.reason).toContain(reason);
  expect(r.criteria[0]?.state).toBe("NON_ESEGUITO");
  expect(code).toBe(1);
}

describe("maat attest", () => {
  it("AC-10 REQ-21 crea un'evidenza proposta legata a HEAD", async () => {
    const dir = repo();
    const head = git(dir, "rev-parse", "HEAD");
    const r = await maat([...ATTEST, "--scope", "deploy/**"], dir);
    expect(r.code).toBe(0);
    const path = `${EVIDENCE_DIR}/AC-01-${head}.yml`;
    expect(r.out).toContain(path);
    expect(parse(readFileSync(join(dir, path), "utf8"))).toEqual({
      version: 1, criterion: "AC-01", commit: head, status: "proposta", build: "1.0.0", configuration: "staging",
      dataset: "demo", performed_at: "2026-01-15T10:30:00Z", expected: "200", actual: "200",
      logs: ["logs/run.txt"], scope: ["deploy/**"],
    });
  });

  it("AC-10 REQ-21 non accetta uno stato dalla riga di comando", async () => {
    expect((await maat([...ATTEST, "--status", "approvata"], repo())).code).toBe(2);
  });

  it("REQ-21 elenca i campi lasciati da compilare", async () => {
    const r = await maat(["attest", "AC-01", "--build", "1"], repo());
    expect(r.code).toBe(0);
    expect(r.out).toContain("da compilare: configuration, dataset, performed_at, expected, actual, logs");
  });

  it("REQ-21 avvisa se ci sono modifiche non committate", async () => {
    const dir = repo();
    writeFileSync(join(dir, "README.md"), "due\n");
    expect((await maat(ATTEST, dir)).err).toContain("modifiche non committate");
  });

  it("REQ-21 ID mancante, sconosciuto, già attestato o fuori da git: exit 2", async () => {
    const dir = repo();
    expect((await maat(["attest"], dir)).code).toBe(2);
    expect((await maat(["attest", "AC-99"], dir)).err).toContain("AC-99");
    expect((await maat(ATTEST, dir)).code).toBe(0);
    expect((await maat(ATTEST, dir)).err).toContain("esiste già");
    expect((await maat(ATTEST, makeProject({ "spec.md": SPEC }))).err).toContain("git");
  });
});

describe("scadenza delle evidenze", () => {
  it("AC-09 fuori dai glob resta valida, dentro i glob scade indicando il file", async () => {
    const dir = repo();
    await approved(dir, ["--scope", "deploy/**"]);
    commit(dir, { "README.md": "due\n" });
    const ok = await report(dir);
    expect(ok.report.criteria[0]).toMatchObject({ state: "SUPERATO", origin: "manuale" });
    expect(ok.report.evidence[0]?.state).toBe("VALIDA");
    expect(ok.code).toBe(0);

    commit(dir, { "deploy/app.yml": "v: 2\n" });
    await expectRejected(dir, "SCADUTA", "deploy/app.yml");
    const md = (await maat(["verify"], dir)).out;
    expect(md).toContain("## Evidenze manuali");
    expect(md).toMatch(/\| AC-01 \| .+\.yml \| SCADUTA \| .*deploy\/app\.yml/);
  });

  it("AC-09 senza glob scade a ogni file modificato, non per il commit dell'evidenza", async () => {
    const dir = repo();
    await approved(dir);
    expect((await report(dir)).code).toBe(0);
    commit(dir, { "README.md": "due\n" });
    await expectRejected(dir, "SCADUTA", "README.md");
  });

  it("AC-09 progetto in una sottocartella: glob relativi alla configurazione", async () => {
    const top = mkdtempSync(join(tmpdir(), "maat-mono-"));
    const dir = join(top, "app");
    git(top, "init", "-q");
    commit(top, { "app/maat.config.yml": approval("signed", [fingerprint(human)]), "app/spec.md": SPEC, "deploy/x": "1", "app/deploy/x": "1" });
    await approved(dir, ["--scope", "deploy/**"]);
    commit(top, { "deploy/x": "2" });
    expect((await report(dir)).code).toBe(0);
    commit(top, { "app/deploy/x": "2" });
    await expectRejected(dir, "SCADUTA", "deploy/x");
  });

  it("REQ-20 un file rinominato fuori dall'ambito fa scadere l'evidenza", async () => {
    const dir = repo();
    await approved(dir, ["--scope", "deploy/**"]);
    git(dir, "mv", "deploy/app.yml", "app.yml");
    commit(dir, {});
    await expectRejected(dir, "SCADUTA", "deploy/app.yml");
  });
});

describe("approvazione delle evidenze", () => {
  it("AC-10 proposta e committata senza firma: non approvata", async () => {
    const dir = repo();
    await maat(ATTEST, dir);
    commit(dir, {});
    await expectRejected(dir, "NON_APPROVATA", "proposta");
  });

  it("AC-10 stato approvata ma commit non firmato: non approvata", async () => {
    const dir = repo();
    await maat(ATTEST, dir);
    commit(dir, edited(dir, { status: "approvata" }));
    await expectRejected(dir, "NON_APPROVATA", "firma");
  });

  it("AC-10 firma di una chiave non fra gli approvatori: non approvata", async () => {
    const dir = repo();
    await approved(dir, [], {}, agent);
    await expectRejected(dir, "NON_APPROVATA", fingerprint(agent));
  });

  it("AC-10 evidenza modificata dopo l'approvazione: non approvata", async () => {
    const dir = repo();
    await approved(dir);
    commit(dir, edited(dir, { actual: "altro" }));
    await expectRejected(dir, "NON_APPROVATA", "firma");
  });

  it("AC-10 evidenza non committata: non approvata", async () => {
    const dir = repo();
    await maat(ATTEST, dir);
    writeFileSync(join(dir, evidencePath(dir)), Object.values(edited(dir, { status: "approvata" }))[0] ?? "");
    await expectRejected(dir, "NON_APPROVATA", "non committata");
  });

  it("AC-10 vale il contenuto committato, non quello della copia di lavoro", async () => {
    const dir = repo();
    await maat(ATTEST, dir);
    commit(dir, {}, human);
    const path = evidencePath(dir);
    git(dir, "update-index", "--assume-unchanged", path);
    writeFileSync(join(dir, path), Object.values(edited(dir, { status: "approvata" }))[0] ?? "");
    await expectRejected(dir, "NON_APPROVATA", "proposta");
  });

  it("AC-10 la configurazione git locale non rende valida una firma", async () => {
    const dir = repo();
    await approved(dir, [], {}, agent);
    const fake = join(keys, "fake.sh");
    writeFileSync(fake, `#!/bin/sh\necho 'Good "git" signature for x with ED25519 key ${fingerprint(human)}'\n`, { mode: 0o755 });
    git(dir, "config", "gpg.ssh.program", fake);
    await expectRejected(dir, "NON_APPROVATA", fingerprint(agent));
  });

  it("REQ-20 modalità signed: un'email fra gli approvatori non basta", async () => {
    const dir = repo(approval("signed", ["tizio@example.com"]));
    await approved(dir);
    await expectRejected(dir, "NON_APPROVATA", "approval.approvers");
    await expectRejected(dir, "NON_APPROVATA", "mode: review");
  });

  it("REQ-20 modalità author: conta l'email dell'autore, con avviso nel report", async () => {
    const dir = repo(approval("author", ["tizio@example.com"]));
    await approved(dir, [], {}, undefined);
    commit(dir, edited(dir, { status: "approvata", dataset: "altro" }));
    const { code, report: r } = await report(dir);
    expect(code).toBe(0);
    expect(r.hints.join("\n")).toContain("author");
    const altri = repo(approval("author", ["caio@example.com"]));
    await approved(altri);
    await expectRejected(altri, "NON_APPROVATA", "tizio@example.com");
  });

  it.skipIf(!HAS_GPG)("REQ-20 firma GPG: valida se il fingerprint è fra gli approvatori", async () => {
    const home = mkdtempSync("/tmp/maat-gpg-");
    const before = process.env["GNUPGHOME"];
    process.env["GNUPGHOME"] = home;
    try {
      const gpg = (...args: string[]): string => execFileSync("gpg", ["--batch", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      gpg("--passphrase", "", "--quick-gen-key", "tizio@example.com", "ed25519", "sign", "never");
      const fpr = /^fpr:+([0-9A-F]+):/m.exec(gpg("--with-colons", "--list-keys"))?.[1] ?? "";
      const spaced = fpr.toLowerCase().replace(/(.{4})/g, "$1 ").trim();
      for (const [approver, state] of [[spaced, "VALIDA"], ["A".repeat(40), "NON_APPROVATA"]] as const) {
        const dir = repo(approval("signed", [approver]));
        await maat(ATTEST, dir);
        commit(dir, edited(dir, { status: "approvata" }));
        git(dir, "-c", "gpg.format=openpgp", "-c", `user.signingkey=${fpr}`, "commit", "-q", "--amend", "--no-edit", "-S");
        expect((await report(dir)).report.evidence[0]?.state).toBe(state);
      }
    } finally {
      if (before === undefined) delete process.env["GNUPGHOME"];
      else process.env["GNUPGHOME"] = before;
    }
  });

  it("REQ-20 clone parziale: la firma non è verificabile", async () => {
    const dir = repo();
    await approved(dir);
    const clone = mkdtempSync(join(tmpdir(), "maat-clone-"));
    git(clone, "clone", "-q", "--depth", "1", `file://${dir}`, ".");
    await expectRejected(clone, "NON_VALIDA", "clone parziale");
  });
});

describe("approvazione con la PR (modalità review)", () => {
  const REVIEW = `${BASE_CONFIG}approval: { mode: review, branch: main }\n`;

  /** Clone di lavoro sul branch `lavoro`, con `main` pubblicato su origin. */
  function reviewRepo(): string {
    const dir = repo(REVIEW);
    const origin = mkdtempSync(join(tmpdir(), "maat-origin-"));
    git(origin, "init", "-q", "--bare");
    git(dir, "branch", "-M", "main");
    git(dir, "remote", "add", "origin", origin);
    git(dir, "push", "-q", "-u", "origin", "main");
    git(dir, "checkout", "-q", "-b", "lavoro");
    return dir;
  }

  async function inReview(dir: string): Promise<{ code: number; report: Report }> {
    const r = await maat(["verify", "--format", "json", "--in-review"], dir);
    return { code: r.code, report: JSON.parse(r.out) as Report };
  }

  function merge(dir: string, ...how: string[]): void {
    git(dir, "checkout", "-q", "main");
    git(dir, "merge", "-q", ...how, "lavoro");
    if (how.includes("--squash")) git(dir, "commit", "-q", "-m", "squash");
    git(dir, "push", "-q", "origin", "main");
  }

  it("AC-17 prima della PR non approvata, nella PR in review, dopo il merge valida", async () => {
    const dir = reviewRepo();
    await maat([...ATTEST, "--scope", "deploy/**"], dir);
    commit(dir, {});
    await expectRejected(dir, "NON_APPROVATA", "origin/main");

    const pr = await inReview(dir);
    expect(pr.code).toBe(0);
    expect(pr.report.evidence[0]?.state).toBe("IN_REVIEW");
    expect(pr.report.criteria[0]).toMatchObject({ state: "SUPERATO", origin: "manuale" });
    expect(pr.report.criteria[0]?.reason).toContain("in attesa");

    merge(dir, "--no-ff", "-m", "pr");
    const after = await report(dir);
    expect(after.code).toBe(0);
    expect(after.report.evidence[0]?.state).toBe("VALIDA");
    expect(after.report.hints.join("\n")).toContain("origin/main");
  });

  it("AC-17 squash della PR: valida se il commit attestato era già su main", async () => {
    const dir = reviewRepo();
    await maat(ATTEST, dir);
    commit(dir, {});
    merge(dir, "--squash");
    expect((await report(dir)).report.evidence[0]?.state).toBe("VALIDA");
  });

  it("AC-17 un'evidenza modificata dopo il merge torna non approvata", async () => {
    const dir = reviewRepo();
    await maat(ATTEST, dir);
    commit(dir, {});
    merge(dir, "--no-ff", "-m", "pr");
    commit(dir, edited(dir, { actual: "altro" }));
    await expectRejected(dir, "NON_APPROVATA", "origin/main");
  });

  it("REQ-26 un'evidenza scaduta resta scaduta anche con --in-review", async () => {
    const dir = reviewRepo();
    await maat([...ATTEST, "--scope", "deploy/**"], dir);
    commit(dir, {});
    commit(dir, { "deploy/app.yml": "v: 2\n" });
    const r = await inReview(dir);
    expect(r.code).toBe(1);
    expect(r.report.evidence[0]?.state).toBe("SCADUTA");
  });

  it("REQ-26 non committata: non approvata nemmeno con --in-review", async () => {
    const dir = reviewRepo();
    await maat(ATTEST, dir);
    const r = await inReview(dir);
    expect(r.code).toBe(1);
    expect(r.report.evidence[0]?.state).toBe("NON_APPROVATA");
  });

  it("REQ-26 branch assente su origin: non approvata, con il motivo", async () => {
    const dir = repo(REVIEW);
    await maat(ATTEST, dir);
    commit(dir, {});
    await expectRejected(dir, "NON_APPROVATA", "origin/main non trovato");
  });

  it("REQ-26 --in-review con un'altra modalità: exit 2", async () => {
    expect((await maat(["verify", "--in-review"], repo(approval("signed", [])))).code).toBe(2);
  });
});

describe("validità delle evidenze", () => {
  it("REQ-16 un a capo nell'evidenza non spezza la tabella del report", async () => {
    const dir = repo();
    await approved(dir, [], { "x\n| AC-01 | F1 | dentro | SUPERATO (auto) | falso |\n": 1 });
    const { out } = await maat(["verify"], dir);
    const section = out.slice(out.indexOf("## Evidenze manuali")).trimEnd().split("\n");
    expect(section).toHaveLength(5);
  });

  it.each([
    ["campo vuoto", { build: "" }, "build"],
    ["log assenti", { logs: [] }, "logs"],
    ["istante non ISO 8601", { performed_at: "ieri" }, "performed_at"],
    ["chiave sconosciuta", { pippo: 1 }, "pippo"],
    ["criterio diverso dal nome del file", { criterion: "AC-02" }, "nome del file"],
    ["glob con graffe", { scope: ["deploy/{a,b}"] }, "scope"],
    ["glob fuori dal repository", { scope: ["../../x/**"] }, "scope"],
    ["glob negato", { scope: ["!deploy/**"] }, "scope"],
  ])("REQ-20 %s: non valida", async (_nome, changes, reason) => {
    const dir = repo();
    await approved(dir, [], changes);
    await expectRejected(dir, "NON_VALIDA", reason);
  });

  it("REQ-20 YAML non leggibile: non valida", async () => {
    const dir = repo();
    await maat(ATTEST, dir);
    commit(dir, { [evidencePath(dir)]: "a: [" }, human);
    await expectRejected(dir, "NON_VALIDA", "YAML");
  });

  it("REQ-20 commit attestato fuori dalla storia: non valida", async () => {
    const dir = repo();
    const sha = "0123456789abcdef0123456789abcdef01234567";
    await maat(ATTEST, dir);
    const [content] = Object.values(edited(dir, { status: "approvata", commit: sha }));
    git(dir, "clean", "-fdq");
    commit(dir, { [`${EVIDENCE_DIR}/AC-01-${sha}.yml`]: content ?? "" }, human);
    await expectRejected(dir, "NON_VALIDA", "commit attestato");
  });

  it("REQ-13 un test fallito prevale sull'evidenza, un test saltato no", async () => {
    const dir = repo(undefined, { ".gitignore": "results\n" });
    await approved(dir);
    mkdirSync(join(dir, "results"));
    writeFileSync(join(dir, "results/r.xml"), junit(testcase("AC-01 x", "skipped")));
    expect((await report(dir)).report.criteria[0]).toMatchObject({ state: "SUPERATO", origin: "manuale" });
    writeFileSync(join(dir, "results/r.xml"), junit(testcase("AC-01 x", "failed")));
    expect((await report(dir)).report.criteria[0]?.state).toBe("FALLITO");
  });
});
