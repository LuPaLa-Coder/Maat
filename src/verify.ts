import type { Approval } from "./config.js";
import { MaatError } from "./errors.js";
import type { EvidenceReport } from "./evidence.js";
import { escapeForRegex } from "./ids.js";
import type { TestResult, TestStatus } from "./junit.js";
import { isCriterion, isDecision, NO_CRITERIA, type Criterion, type SpecModel } from "./spec/model.js";

export type CriterionState = "SUPERATO" | "FALLITO" | "NON_ESEGUITO" | "NON_APPLICABILE";

export interface CriterionReport {
  id: string;
  phase: string;
  inScope: boolean;
  state: CriterionState;
  origin: "auto" | "manuale" | null;
  reason: string;
  tests: { id: string; status: TestStatus }[];
}

export interface VerifyReport {
  schemaVersion: 1;
  phase: string | null;
  gate: "pass" | "fail";
  criteria: CriterionReport[];
  evidence: EvidenceReport[];
  /** Conteggio dei soli criteri nel perimetro. */
  summary: Record<CriterionState, number>;
  /** Note diagnostiche deterministiche. */
  hints: string[];
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function stateLabel(c: Pick<CriterionReport, "state" | "origin">): string {
  return c.state === "SUPERATO" && c.origin ? `SUPERATO (${c.origin})` : c.state;
}

export interface VerifyOptions {
  /** Assente: tutte le fasi. */
  phase?: string | undefined;
  evidence?: readonly EvidenceReport[];
  approval?: Approval;
  /** ID dichiarati fuori dalla spec (maat.exceptions.yml). */
  declaredIds?: readonly string[];
}

export function verify(
  spec: SpecModel,
  results: readonly TestResult[],
  phases: readonly string[],
  { phase, evidence = [], approval, declaredIds = [] }: VerifyOptions = {},
): VerifyReport {
  if (phase !== undefined && !phases.includes(phase)) {
    throw new MaatError(`--phase ${phase}: fase sconosciuta (fasi: ${phases.join(", ")})`, 2);
  }
  const limit = phase === undefined ? Infinity : phases.indexOf(phase);

  const criteria: Criterion[] = [];
  const seen = new Set<string>();
  for (const d of spec.definitions) {
    if (isCriterion(d) && !seen.has(d.id)) {
      seen.add(d.id);
      criteria.push(d);
    }
  }
  if (criteria.length === 0) throw new MaatError(NO_CRITERIA, 2);
  criteria.sort((a, b) => cmp(a.id, b.id));
  const decisions = spec.definitions.filter(isDecision).filter((d) => d.status?.toLowerCase() === "approvata");

  const coverage = new Map<string, TestResult[]>();
  for (const r of results) {
    for (const id of r.covers) {
      const list = coverage.get(id) ?? [];
      list.push(r);
      coverage.set(id, list);
    }
  }

  const summary: Record<CriterionState, number> = { SUPERATO: 0, FALLITO: 0, NON_ESEGUITO: 0, NON_APPLICABILE: 0 };
  let gate: "pass" | "fail" = "pass";

  const reports = criteria.map((c): CriterionReport => {
    const idx = phases.indexOf(c.phase);
    if (idx < 0) {
      throw new MaatError(`${c.file}:${c.line}: ${c.id}: fase sconosciuta ${c.phase} (fasi: ${phases.join(", ")})`, 2);
    }
    const inScope = idx <= limit;
    const verified = phase ?? c.phase;
    const tests = (coverage.get(c.id) ?? [])
      .map((t) => ({ id: t.id, status: t.status }))
      .sort((a, b) => cmp(a.id, b.id) || cmp(a.status, b.status));
    const failed = tests.filter((t) => t.status === "failed").length;
    const passed = tests.filter((t) => t.status === "passed").length;

    let state: CriterionState;
    let origin: CriterionReport["origin"] = null;
    let reason: string;
    const attested = evidence.filter((e) => e.criterion === c.id);
    const valid = attested.find((e) => e.state === "VALIDA") ?? attested.find((e) => e.state === "IN_REVIEW");
    const excluder = decisions.find((d) =>
      d.excludes.some((e) => e.ids.includes(c.id) && (e.phases.length === 0 || e.phases.includes(verified))),
    );
    if (excluder) {
      state = "NON_APPLICABILE";
      reason = `escluso da ${excluder.id}`;
    } else if (failed > 0) {
      state = "FALLITO";
      reason = plural(failed, "test fallito", "test falliti");
    } else if (c.undetermined) {
      state = "NON_ESEGUITO";
      reason = "soglia da determinare";
    } else if (passed > 0) {
      state = "SUPERATO";
      origin = "auto";
      reason = plural(passed, "test superato", "test superati");
    } else if (valid) {
      state = "SUPERATO";
      origin = "manuale";
      reason = `evidenza ${valid.reason}`;
    } else {
      state = "NON_ESEGUITO";
      reason = tests.length > 0 ? "test solo saltati" : "nessun test lo copre";
      if (attested.length > 0) reason += "; nessuna evidenza manuale valida";
    }

    if (inScope) {
      summary[state]++;
      if (state !== "SUPERATO" && state !== "NON_APPLICABILE") gate = "fail";
    }
    return { id: c.id, phase: c.phase, inScope, state, origin, reason, tests };
  });

  const hints: string[] = [];
  if (!reports.some((r) => r.inScope)) hints.push(`nessun criterio nel perimetro della fase ${phase}: il gate non verifica nulla`);
  const known = new Set([...seen, ...declaredIds]);
  const strays = results.map((r) => r.covers.filter((id) => !known.has(id))).filter((ids) => ids.length > 0);
  if (strays.length > 0) {
    const ids = [...new Set(strays.flat())].sort(cmp);
    const list = ids.slice(0, 5).join(", ") + (ids.length > 5 ? ` e altri ${ids.length - 5}` : "");
    hints.push(`${strays.length} test citano criteri non definiti nella spec: ${list}`);
  }
  if (approval?.mode === "author" && evidence.length > 0) {
    hints.push("approvazione in modalità author: l'email dell'autore non distingue un umano da un agente (usa approval.mode: signed)");
  }
  if (approval?.mode === "review" && evidence.length > 0) {
    hints.push(`approvazione in modalità review: vale solo se origin/${approval.branch} accetta modifiche unicamente con PR approvate da un umano`);
  }
  const prefixes = [...new Set(criteria.map((c) => c.prefix))];
  if (prefixes.length > 0) {
    const dashless = new RegExp(`(?<![A-Za-z0-9])(?:${prefixes.map(escapeForRegex).join("|")})\\d+(?![A-Za-z0-9])`);
    const names = results.filter((r) => r.covers.length === 0).map((r) => r.name).sort(cmp);
    const hits = names.filter((n) => dashless.test(n));
    const example = hits[0] ? dashless.exec(hits[0])?.[0] : undefined;
    if (example) {
      hints.push(
        `${hits.length} test citano un ID senza trattino (es. ${example}) e non coprono nessun criterio: ` +
          "rinominali con il trattino, usa la property maat.covers o configura tests.id_forms",
      );
    }
  }

  return { schemaVersion: 1, phase: phase ?? null, gate, criteria: reports, evidence: [...evidence], summary, hints };
}

export function verifyExitCode(report: VerifyReport): number {
  return report.gate === "pass" ? 0 : 1;
}
