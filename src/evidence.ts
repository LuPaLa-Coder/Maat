import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import type { Approval, Config } from "./config.js";
import { MaatError } from "./errors.js";
import { blobId, git, hasRef, headCommit, isAncestor, isShallow, lastCommitOf } from "./git.js";
import { readText } from "./project.js";
import { isCriterion, type SpecModel } from "./spec/model.js";

export const EVIDENCE_DIR = ".maat/evidence";

export type EvidenceState = "VALIDA" | "IN_REVIEW" | "SCADUTA" | "NON_APPROVATA" | "NON_VALIDA";

export interface EvidenceReport {
  criterion: string;
  file: string;
  state: EvidenceState;
  reason: string;
}

const TEXT_FIELDS = ["build", "configuration", "dataset", "performed_at", "expected", "actual"] as const;
type TextField = (typeof TEXT_FIELDS)[number];

export type EvidenceInput = Partial<Record<TextField, string>> & { logs: string[]; scope: string[] };

interface Evidence extends Record<TextField, string> {
  version: 1;
  criterion: string;
  commit: string;
  status: "proposta" | "approvata";
  logs: string[];
  scope: string[];
}

const KEYS: readonly string[] = ["version", "criterion", "commit", "status", ...TEXT_FIELDS, "logs", "scope"];
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
/** Sintassi che i pathspec di git leggerebbero alla lettera: l'evidenza non scadrebbe mai. */
const UNSUPPORTED_GLOB = /[{}]|[@!+?*]\(|^!/;

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function isTextList(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string" && x.trim().length > 0);
}

/** Restituisce l'evidenza o il motivo per cui non è valida. */
function parseEvidence(text: string, fileName: string): Evidence | string {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch {
    return "YAML non leggibile";
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return "il documento deve essere una mappa";
  const o = raw as Record<string, unknown>;
  const unknown = Object.keys(o).find((k) => !KEYS.includes(k));
  if (unknown !== undefined) return `${unknown}: chiave sconosciuta`;
  if (o["version"] !== 1) return "version: valore ammesso: 1";
  if (typeof o["commit"] !== "string" || !COMMIT.test(o["commit"])) return "commit: serve lo SHA completo";
  if (fileName !== `${String(o["criterion"])}-${o["commit"]}.yml`) return "criterion e commit non corrispondono al nome del file";
  if (o["status"] !== "proposta" && o["status"] !== "approvata") return "status: ammessi proposta, approvata";
  for (const k of TEXT_FIELDS) {
    const v = o[k];
    if (typeof v !== "string" || v.trim().length === 0) return `${k}: obbligatorio, testo non vuoto`;
  }
  const at = o["performed_at"] as string;
  if (!INSTANT.test(at) || Number.isNaN(Date.parse(at))) return "performed_at: serve un istante ISO 8601 con fuso orario";
  if (!isTextList(o["logs"]) || o["logs"].length === 0) return "logs: almeno un riferimento";
  const scope = o["scope"] ?? [];
  if (!isTextList(scope)) return "scope: deve essere una lista di glob";
  const bad = scope.find((g) => UNSUPPORTED_GLOB.test(g));
  if (bad !== undefined) return `scope: glob non supportato: ${bad}`;
  return { ...(o as unknown as Evidence), scope };
}

const normalizeKey = (k: string): string => (k.startsWith("SHA256:") ? k : k.replace(/\s+/g, "").toUpperCase());
const isFingerprint = (k: string): boolean => /^SHA256:|^(?:[0-9A-F]{40}|[0-9A-F]{64})$/.test(normalizeKey(k));

type Outcome = { by: string } | { pending: string } | { reason: string };

function checkReview(root: string, head: string, path: string, branch: string, inReview: boolean): Outcome {
  const ref = `refs/remotes/origin/${branch}`;
  if (!hasRef(root, ref)) return { reason: `origin/${branch} non trovato: scarica il branch con git fetch` };
  if (blobId(root, ref, path) === blobId(root, head, path)) return { by: `PR su origin/${branch}` };
  return inReview
    ? { pending: `in attesa di approvazione della PR verso ${branch}` }
    : { reason: `non ancora su origin/${branch}: serve una PR approvata` };
}

/** Chi ha approvato, oppure il motivo per cui l'approvazione non vale. */
function checkApproval(root: string, head: string, path: string, approval: Approval, inReview: boolean): Outcome {
  if (approval.mode === "review") return checkReview(root, head, path, approval.branch, inReview);
  const last = lastCommitOf(root, head, path);
  if (!last) return { reason: "commit di approvazione non trovato" };
  if (approval.mode === "author") {
    return approval.approvers.includes(last.authorEmail)
      ? { by: last.authorEmail }
      : { reason: `${last.authorEmail} non è fra gli approvatori` };
  }
  const trusted = approval.approvers.filter(isFingerprint).map(normalizeKey);
  if (trusted.length === 0) return { reason: "nessun fingerprint in approval.approvers (richiesto in modalità signed; per approvare con la PR usa mode: review)" };
  const [key] = last.signedBy;
  if (key === undefined) return { reason: "l'ultimo commit dell'evidenza non ha una firma valida" };
  const by = last.signedBy.find((k) => trusted.includes(normalizeKey(k)));
  return by === undefined ? { reason: `la chiave ${key} non è fra gli approvatori` } : { by };
}

function evaluate(config: Config, criteria: ReadonlySet<string>, head: string | undefined, name: string, inReview: boolean): EvidenceReport {
  const { root } = config;
  const file = `${EVIDENCE_DIR}/${name}`;
  const committed = head === undefined ? undefined : git(root, "cat-file", "blob", `${head}:./${file}`);
  const e = parseEvidence(committed ?? readText(root, file), name);
  const criterion = typeof e === "string" ? name.replace(/-[0-9a-f]+\.ya?ml$/, "") : e.criterion;
  const as = (state: EvidenceState, reason: string): EvidenceReport => ({ criterion, file, state, reason });

  if (typeof e === "string") return as("NON_VALIDA", e);
  if (!criteria.has(criterion)) return as("NON_VALIDA", `criterio ${criterion} non definito nella spec`);
  if (head === undefined) return as("NON_VALIDA", "nessun commit git leggibile");
  if (committed === undefined) return as("NON_APPROVATA", "evidenza non committata");
  if (config.approval.mode !== "review" && e.status !== "approvata") return as("NON_APPROVATA", "stato proposta");
  // Nel commit di confine di un clone parziale ogni file risulta aggiunto lì, firma compresa.
  if (isShallow(root)) return as("NON_VALIDA", "clone parziale: serve la storia completa (fetch-depth: 0)");
  const approval = checkApproval(root, head, file, config.approval, inReview);
  if ("reason" in approval) return as("NON_APPROVATA", approval.reason);
  if (!isAncestor(root, e.commit, head)) return as("NON_VALIDA", "commit attestato assente dalla storia del commit verificato");

  const scope = e.scope.length > 0 ? e.scope.map((g) => `:(glob)${g}`) : [":(top)"];
  const diff = git(
    root, "diff-tree", "-r", "-z", "--name-only", "--no-renames", e.commit, head,
    "--", ...scope, `:(exclude)${EVIDENCE_DIR}`,
  );
  if (diff === undefined) return as("NON_VALIDA", "scope: glob non leggibile da git");
  const first = diff.split("\0").filter((f) => f.length > 0).sort(cmp)[0];
  if (first !== undefined) return as("SCADUTA", `invalidata da ${first}`);
  if ("pending" in approval) return as("IN_REVIEW", approval.pending);
  return as("VALIDA", `approvata da ${approval.by}`);
}

export function loadEvidence(config: Config, spec: SpecModel, inReview = false): EvidenceReport[] {
  if (inReview && config.approval.mode !== "review") {
    throw new MaatError("verify: --in-review richiede approval.mode: review", 2);
  }
  const dir = join(config.root, EVIDENCE_DIR);
  if (!existsSync(dir)) return [];
  const names = readdirSync(dir).filter((n) => /\.ya?ml$/.test(n)).sort(cmp);
  if (names.length === 0) return [];
  const criteria = new Set(spec.definitions.filter(isCriterion).map((d) => d.id));
  const head = headCommit(config.root);
  return names.map((n) => evaluate(config, criteria, head, n, inReview));
}

export interface Attestation {
  file: string;
  missing: string[];
  /** La copia di lavoro non coincide con il commit attestato. */
  dirty: boolean;
}

/** Crea un'evidenza, sempre in stato `proposta`: approvarla spetta a un umano. */
export function attest(config: Config, spec: SpecModel, id: string, input: EvidenceInput): Attestation {
  if (!spec.definitions.some((d) => isCriterion(d) && d.id === id)) {
    throw new MaatError(`attest: ${id} non è un criterio definito nella spec`, 2);
  }
  const commit = headCommit(config.root);
  if (commit === undefined) throw new MaatError("attest: serve un repository git con almeno un commit", 2);
  const file = `${EVIDENCE_DIR}/${id}-${commit}.yml`;
  if (existsSync(join(config.root, file))) throw new MaatError(`attest: ${file} esiste già`, 2);

  const { logs, scope } = input;
  const text = (k: TextField): string => input[k] ?? "";
  const evidence: Evidence = {
    version: 1,
    criterion: id,
    commit,
    status: "proposta",
    build: text("build"),
    configuration: text("configuration"),
    dataset: text("dataset"),
    performed_at: text("performed_at"),
    expected: text("expected"),
    actual: text("actual"),
    logs,
    scope,
  };
  const status = git(config.root, "status", "--porcelain", "--", ":(top)", `:(exclude)${EVIDENCE_DIR}`);
  mkdirSync(join(config.root, EVIDENCE_DIR), { recursive: true });
  writeFileSync(join(config.root, file), stringify(evidence), "utf8");
  const missing: string[] = TEXT_FIELDS.filter((k) => evidence[k].trim().length === 0);
  if (logs.length === 0) missing.push("logs");
  return { file, missing, dirty: status !== "" };
}
