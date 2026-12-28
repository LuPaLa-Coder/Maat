import type { Role } from "../config.js";

export interface Exclusion {
  ids: string[];
  /** Vuoto: tutte le fasi. */
  phases: string[];
}

interface DefinitionBase {
  id: string;
  prefix: string;
  file: string;
  line: number;
  /** Blocco di testo originale della definizione. */
  text: string;
  /** ID referenziati nel blocco (unici, ordinati), esclusa la definizione. */
  refs: string[];
}

export interface Criterion extends DefinitionBase {
  role: "criterion";
  phase: string;
  undetermined: boolean;
}

export interface Decision extends DefinitionBase {
  role: "decision";
  status: string | undefined;
  excludes: Exclusion[];
}

export interface OtherDefinition extends DefinitionBase {
  role: Exclude<Role, "criterion" | "decision">;
}

export type Definition = Criterion | Decision | OtherDefinition;

export interface Reference {
  id: string;
  prefix: string;
  file: string;
  line: number;
  column: number;
  /** ID della definizione che contiene il riferimento, se esiste. */
  definitionId: string | undefined;
}

export interface SpecModel {
  files: string[];
  definitions: Definition[];
  references: Reference[];
  /** Fasi dichiarate nel front-matter della prima spec. */
  frontMatterPhases: string[] | undefined;
}

export const NO_CRITERIA =
  "nessun criterio riconosciuto: servono definizioni come `AC-01 — Titolo`, non tra backtick né in blocchi di codice, con un prefisso di ruolo criterion";

export function isCriterion(d: Definition): d is Criterion {
  return d.role === "criterion";
}

export function isDecision(d: Definition): d is Decision {
  return d.role === "decision";
}
