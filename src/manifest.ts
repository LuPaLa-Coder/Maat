import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MaatError } from "./errors.js";
import type { Exceptions } from "./exceptions.js";
import type { TestResult } from "./junit.js";
import { isCriterion, type SpecModel } from "./spec/model.js";

export const MANIFEST_FILE = "maat.manifest.json";

export interface ManifestDefinition {
  id: string;
  role: string;
  file: string;
  line: number;
  refs: string[];
  phase?: string;
}

export interface Manifest {
  schemaVersion: 1;
  definitions: ManifestDefinition[];
  coverage: Record<string, string[]>;
  exceptions: Exceptions;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function buildManifest(spec: SpecModel, results: readonly TestResult[], exceptions: Exceptions): Manifest {
  const definitions = spec.definitions
    .map((d): ManifestDefinition => {
      const base = { id: d.id, role: d.role, file: d.file, line: d.line, refs: [...d.refs] };
      return isCriterion(d) ? { ...base, phase: d.phase } : base;
    })
    .sort((a, b) => cmp(a.id, b.id) || cmp(a.file, b.file) || a.line - b.line);

  const coverage: Record<string, string[]> = {};
  for (const d of spec.definitions) if (isCriterion(d)) coverage[d.id] = [];
  for (const r of results) {
    for (const id of r.covers) {
      const list = coverage[id];
      if (list && !list.includes(r.id)) list.push(r.id);
    }
  }
  for (const list of Object.values(coverage)) list.sort(cmp);

  return { schemaVersion: 1, definitions, coverage, exceptions };
}

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (typeof v === "object" && v !== null) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort(cmp)) out[k] = canonical((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}

export function serializeManifest(m: Manifest): string {
  return `${JSON.stringify(canonical(m), null, 2)}\n`;
}

export function writeManifest(root: string, m: Manifest): void {
  writeFileSync(join(root, MANIFEST_FILE), serializeManifest(m), "utf8");
}

export function readManifest(root: string): Manifest {
  const path = join(root, MANIFEST_FILE);
  if (!existsSync(path)) throw new MaatError(`${MANIFEST_FILE}: file mancante (generalo con "maat manifest")`, 2);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new MaatError(`${MANIFEST_FILE}: JSON non valido (${e instanceof Error ? e.message : String(e)})`, 2);
  }
  const o = raw as Partial<Manifest> | null;
  if (
    typeof o !== "object" || o === null || o.schemaVersion !== 1 ||
    !Array.isArray(o.definitions) || typeof o.coverage !== "object" || o.coverage === null
  ) {
    throw new MaatError(`${MANIFEST_FILE}: struttura non valida (schemaVersion 1, definitions, coverage)`, 2);
  }
  return o as Manifest;
}

/** Segnalazioni di regressione tra il manifest versionato e quello appena generato. */
export function checkManifest(previous: Manifest, current: Manifest): string[] {
  const out: string[] = [];
  for (const id of Object.keys(previous.coverage).sort(cmp)) {
    const before = previous.coverage[id] ?? [];
    const after = current.coverage[id];
    if (after === undefined) continue;
    const gone = before.filter((t) => !after.includes(t));
    const added = after.filter((t) => !before.includes(t));
    const label = added.length >= gone.length ? "test rinominato o sostituito" : "test rimosso dalla copertura";
    for (const t of gone) out.push(`${id}: ${label}: ${t}`);
    if (before.length > 0 && after.length === 0) out.push(`${id}: criterio non più coperto`);
  }
  const now = new Set(current.definitions.map((d) => d.id));
  for (const id of [...new Set(previous.definitions.map((d) => d.id))].sort(cmp)) {
    if (!now.has(id)) out.push(`${id}: ID definito in precedenza non più presente`);
  }
  return out.sort(cmp);
}
