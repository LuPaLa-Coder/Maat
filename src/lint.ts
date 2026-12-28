import type { Config } from "./config.js";
import type { Exceptions } from "./exceptions.js";
import { buildAliasMatcher, buildIdMatcher } from "./ids.js";
import { isCriterion, NO_CRITERIA, type SpecModel } from "./spec/model.js";

export type Severity = "error" | "warning";

export interface Finding {
  code: string;
  severity: Severity;
  file: string;
  line: number;
  message: string;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function lint(
  spec: SpecModel,
  config: Config,
  exceptions: Exceptions,
  testSources: readonly string[],
  phases: readonly string[],
): Finding[] {
  const out: Finding[] = [];
  const add = (code: string, severity: Severity, file: string, line: number, message: string): void => {
    out.push({ code, severity, file, line, message });
  };

  const criteria = spec.definitions.filter(isCriterion);
  if (criteria.length === 0) add("MAAT-L006", "error", spec.files[0] ?? config.file, 1, NO_CRITERIA);
  for (const c of criteria) {
    if (!phases.includes(c.phase)) {
      add("MAAT-L007", "error", c.file, c.line, `criterio ${c.id} con fase ${c.phase} non configurata (fasi: ${phases.join(", ")})`);
    }
  }

  const defined = new Set<string>(exceptions.ids.map((e) => e.id));
  const seen = new Set<string>();
  for (const d of spec.definitions) {
    if (seen.has(d.id)) add("MAAT-L001", "error", d.file, d.line, `ID ${d.id} definito più volte`);
    seen.add(d.id);
    defined.add(d.id);
  }

  for (const r of spec.references) {
    if (!defined.has(r.id)) add("MAAT-L002", "error", r.file, r.line, `riferimento a ${r.id} non definito`);
  }

  const patterns = new Map(config.prefixes.map((p) => [p.name, p.pattern] as const));
  const checkSchema = (id: string, prefix: string, file: string, line: number): void => {
    const re = patterns.get(prefix);
    if (re && !re.test(id)) add("MAAT-L003", "error", file, line, `ID ${id} non conforme allo schema ${re.source} del prefisso ${prefix}`);
  };
  for (const d of spec.definitions) checkSchema(d.id, d.prefix, d.file, d.line);
  for (const r of spec.references) checkSchema(r.id, r.prefix, r.file, r.line);

  if (config.testSources.length > 0) {
    const criterionPrefixes = config.prefixes.filter((p) => p.role === "criterion").map((p) => p.name);
    const matcher = buildIdMatcher(criterionPrefixes);
    const aliases = buildAliasMatcher(
      criteria.map((d) => d.id),
      config.testIdForms,
    );
    const cited = new Set<string>();
    for (const text of testSources) {
      for (const t of matcher.find(text)) cited.add(t.id);
      for (const id of aliases.find(text)) cited.add(id);
    }
    for (const d of spec.definitions) {
      if (isCriterion(d) && !cited.has(d.id)) {
        add("MAAT-L004", "warning", d.file, d.line, `criterio ${d.id} non citato in nessun sorgente di test`);
      }
    }
  }

  const referencedByCriteria = new Set<string>();
  for (const d of spec.definitions) if (isCriterion(d)) for (const r of d.refs) referencedByCriteria.add(r);
  for (const d of spec.definitions) {
    if (d.role === "requirement" && !referencedByCriteria.has(d.id)) {
      add("MAAT-L005", "warning", d.file, d.line, `requisito ${d.id} non referenziato da nessun criterio`);
    }
  }

  return out.sort(
    (a, b) => cmp(a.file, b.file) || a.line - b.line || cmp(a.code, b.code) || cmp(a.message, b.message),
  );
}

export function formatFinding(f: Finding): string {
  return `${f.file}:${f.line}: ${f.severity} ${f.code} ${f.message}`;
}

export function lintExitCode(findings: readonly Finding[]): number {
  return findings.some((f) => f.severity === "error") ? 1 : 0;
}
