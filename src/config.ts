import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parse } from "yaml";
import { MaatError } from "./errors.js";

export type Role = "objective" | "decision" | "requirement" | "criterion" | "test" | "other";

const ROLES: readonly Role[] = ["objective", "decision", "requirement", "criterion", "test", "other"];

export interface PrefixDef {
  name: string;
  role: Role;
  pattern: RegExp;
}

export type Approval =
  | { mode: "signed" | "author"; approvers: string[] }
  /** Approva la PR verso `branch`, letto da origin. */
  | { mode: "review"; branch: string };

export interface Config {
  /** Cartella della configurazione: radice di glob e percorsi. */
  root: string;
  file: string;
  specs: string[];
  junit: string[];
  testSources: string[];
  /** Forme alternative con cui i test citano gli ID, es. `{prefix}{rest}` per CL16. */
  testIdForms: string[];
  prefixes: PrefixDef[];
  undeterminedMarkers: string[];
  /** Assente: si ricava dal front-matter della prima spec. */
  phases: string[] | undefined;
  defaultPhase: string;
  approval: Approval;
}

const DEFAULT_BRANCH = "main";

export const DEFAULT_CONFIG_FILE = "maat.config.yml";

type Obj = Record<string, unknown>;

function fail(key: string, reason: string): never {
  throw new MaatError(`config: ${key}: ${reason}`, 2);
}

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function checkKeys(obj: Obj, allowed: readonly string[], where: string): void {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) fail(where ? `${where}.${k}` : k, "chiave sconosciuta");
  }
}

function stringList(v: unknown, key: string, required: boolean): string[] {
  if (v === undefined || v === null) {
    if (required) fail(key, "obbligatoria");
    return [];
  }
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string" || x.length === 0)) {
    fail(key, "deve essere una lista di stringhe non vuote");
  }
  return v as string[];
}

export function parseConfig(text: string, file: string): Config {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch (e) {
    fail(file, `YAML non valido (${e instanceof Error ? e.message.split("\n")[0] : String(e)})`);
  }
  if (!isObj(raw)) fail(file, "il documento deve essere una mappa");

  checkKeys(raw, ["version", "specs", "results", "tests", "phases", "prefixes", "undetermined_markers", "default_phase", "approval"], "");
  if (raw["version"] !== 1) fail("version", "obbligatoria, valore ammesso: 1");

  const specs = stringList(raw["specs"], "specs", true);
  if (specs.length === 0) fail("specs", "almeno un glob");

  let junit: string[] = [];
  if (raw["results"] !== undefined) {
    if (!isObj(raw["results"])) fail("results", "deve essere una mappa");
    checkKeys(raw["results"], ["junit"], "results");
    junit = stringList(raw["results"]["junit"], "results.junit", false);
  }

  let testSources: string[] = [];
  let testIdForms: string[] = [];
  if (raw["tests"] !== undefined) {
    if (!isObj(raw["tests"])) fail("tests", "deve essere una mappa");
    checkKeys(raw["tests"], ["sources", "id_forms"], "tests");
    testSources = stringList(raw["tests"]["sources"], "tests.sources", false);
    testIdForms = stringList(raw["tests"]["id_forms"], "tests.id_forms", false);
    for (const f of testIdForms) {
      if (!f.includes("{prefix}") || !f.includes("{rest}")) fail("tests.id_forms", `"${f}" deve contenere {prefix} e {rest}`);
    }
  }

  const rawPrefixes = raw["prefixes"];
  if (!isObj(rawPrefixes)) fail("prefixes", "obbligatorio, mappa prefisso → { role, pattern }");
  const prefixes: PrefixDef[] = [];
  for (const name of Object.keys(rawPrefixes).sort()) {
    const key = `prefixes.${name}`;
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(name)) fail(key, "prefisso non valido (lettere e cifre, inizia con una lettera)");
    const def = rawPrefixes[name];
    if (!isObj(def)) fail(key, "deve essere { role, pattern }");
    checkKeys(def, ["role", "pattern"], key);
    const role = def["role"];
    if (typeof role !== "string" || !ROLES.includes(role as Role)) {
      fail(`${key}.role`, `ruolo non valido, ammessi: ${ROLES.join(", ")}`);
    }
    const pattern = def["pattern"];
    if (typeof pattern !== "string" || pattern.length === 0) fail(`${key}.pattern`, "obbligatorio");
    let re: RegExp;
    try {
      re = new RegExp(pattern);
    } catch (e) {
      fail(`${key}.pattern`, `regex non compilabile (${e instanceof Error ? e.message : String(e)})`);
    }
    prefixes.push({ name, role: role as Role, pattern: re });
  }
  if (!prefixes.some((p) => p.role === "criterion")) fail("prefixes", "serve almeno un prefisso con role: criterion");

  const markers = raw["undetermined_markers"] === undefined
    ? ["DA_DETERMINARE", "TBD"]
    : stringList(raw["undetermined_markers"], "undetermined_markers", false);

  let phases: string[] | undefined;
  if (raw["phases"] !== undefined) {
    phases = stringList(raw["phases"], "phases", false);
    if (phases.length === 0) fail("phases", "almeno una fase");
    if (new Set(phases).size !== phases.length) fail("phases", "fasi duplicate");
  }

  const defaultPhase = raw["default_phase"] === undefined ? "F1" : raw["default_phase"];
  if (typeof defaultPhase !== "string" || defaultPhase.length === 0) fail("default_phase", "deve essere una stringa");
  if (phases && !phases.includes(defaultPhase)) fail("default_phase", `non presente in phases (${phases.join(", ")})`);

  let approval: Approval = { mode: "review", branch: DEFAULT_BRANCH };
  if (raw["approval"] !== undefined) {
    if (!isObj(raw["approval"])) fail("approval", "deve essere una mappa");
    checkKeys(raw["approval"], ["mode", "approvers", "branch"], "approval");
    const approvers = stringList(raw["approval"]["approvers"], "approval.approvers", false);
    // Chi elenca approvatori senza mode ha scritto la configurazione quando il default era signed.
    const mode = raw["approval"]["mode"] ?? (approvers.length > 0 ? "signed" : "review");
    if (mode !== "signed" && mode !== "author" && mode !== "review") fail("approval.mode", "ammessi: review, signed, author");
    const branch = raw["approval"]["branch"] ?? (mode === "review" ? DEFAULT_BRANCH : undefined);
    if (mode === "review") {
      if (typeof branch !== "string" || !/^[A-Za-z0-9_][\w./-]*$/.test(branch)) {
        fail("approval.branch", "nome di branch non valido");
      }
      if (approvers.length > 0) fail("approval.approvers", "non usato in modalità review: chi approva lo decidono le policy del branch");
      approval = { mode, branch };
    } else {
      if (branch !== undefined) fail("approval.branch", "ammesso solo in modalità review");
      approval = { mode, approvers };
    }
  }

  return {
    root: "",
    file,
    specs,
    junit,
    testSources,
    testIdForms,
    prefixes,
    undeterminedMarkers: markers,
    phases,
    defaultPhase,
    approval,
  };
}

export function loadConfig(configPath: string): Config {
  const abs = resolve(configPath);
  if (!existsSync(abs)) {
    throw new MaatError(`config: ${configPath}: file non trovato (crealo con "maat init")`, 2);
  }
  let text: string;
  try {
    text = readFileSync(abs, "utf8");
  } catch (e) {
    throw new MaatError(`config: ${configPath}: lettura impossibile (${e instanceof Error ? e.message : String(e)})`, 2);
  }
  const config = parseConfig(text, configPath);
  config.root = dirname(abs);
  return config;
}

export const CONFIG_TEMPLATE = `# Configurazione di Maat.
version: 1

# Glob (relativi a questa cartella) delle spec in Markdown.
specs:
  - spec/**/*.md

# Risultati dei test in JUnit XML (necessari a verify e manifest).
results:
  junit:
    - test-results/**/*.xml

# Sorgenti dei test: usati solo dal lint (MAAT-L004). Facoltativo.
tests:
  sources:
    - test/**/*
  # Forme alternative degli ID nei nomi dei test: {prefix}{rest} riconosce CL16 per CL-16.
  # id_forms: ['{prefix}{rest}']

# Ordine delle fasi. Se omesso vale il front-matter \`phases\` della prima spec.
phases: [F1]

# Prefissi degli ID: ruolo (objective|decision|requirement|criterion|test|other)
# e regex che l'ID intero deve rispettare.
prefixes:
  OBJ: { role: objective,   pattern: '^OBJ-\\d{2}$' }
  DEC: { role: decision,    pattern: '^DEC-\\d{2}$' }
  REQ: { role: requirement, pattern: '^REQ-\\d{2}$' }
  AC:  { role: criterion,   pattern: '^AC-\\d{2}$' }

# Marcatori di soglia indeterminata: il criterio che li contiene è NON_ESEGUITO.
undetermined_markers: [DA_DETERMINARE, TBD]

# Fase dei criteri senza riga "Fase:".
default_phase: F1

# Approvazione delle evidenze manuali (.maat/evidence).
approval:
  mode: review        # approva chi approva la PR verso branch; alternative: signed | author
  branch: main        # branch protetto, letto da origin
  # approvers: []     # solo signed (fingerprint SHA256:… o GPG) e author (email)
`;

export function initConfig(path: string, force: boolean): void {
  const abs = resolve(path);
  if (existsSync(abs) && !force) {
    throw new MaatError(`init: ${path} esiste già (usa --force per sovrascriverlo)`, 2);
  }
  writeFileSync(abs, CONFIG_TEMPLATE, "utf8");
}
