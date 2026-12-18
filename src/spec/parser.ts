import { parse } from "yaml";
import type { Config } from "../config.js";
import { buildIdMatcher, escapeForRegex, type IdMatcher } from "../ids.js";
import type { Criterion, Decision, Definition, Exclusion, OtherDefinition, Reference, SpecModel } from "./model.js";

interface SpecInput {
  file: string;
  content: string;
}

interface Found {
  line: number; // indice 0-based
  id: string;
  kind: "table" | "heading" | "paragraph";
}

const blank = (s: string): string => " ".repeat(s.length);

/** Sostituisce front-matter, blocchi recintati e codice inline con spazi, preservando righe e colonne. */
export function maskLines(lines: readonly string[]): { masked: string[]; frontMatter: string | undefined } {
  const masked = [...lines];
  let frontMatter: string | undefined;
  let start = 0;

  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
    if (end > 0) {
      frontMatter = lines.slice(1, end).join("\n");
      for (let i = 0; i <= end; i++) masked[i] = blank(lines[i] ?? "");
      start = end + 1;
    }
  }

  let fence: { char: string; len: number } | undefined;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      masked[i] = blank(line);
      if (m && m[1]?.[0] === fence.char && (m[1]?.length ?? 0) >= fence.len && (m[2] ?? "").trim() === "") {
        fence = undefined;
      }
      continue;
    }
    if (m && m[1]) {
      fence = { char: m[1][0] ?? "`", len: m[1].length };
      masked[i] = blank(line);
      continue;
    }
    masked[i] = line.replace(/(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)/g, (s) => blank(s));
  }
  return { masked, frontMatter };
}

function splitCells(line: string): string[] {
  const t = line.trim();
  const inner = t.startsWith("|") ? t.slice(1) : t;
  const body = inner.endsWith("|") ? inner.slice(0, -1) : inner;
  return body.split("|").map((c) => c.trim());
}

function uniqSorted(xs: Iterable<string>): string[] {
  return [...new Set(xs)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function parseExcludes(maskedBlock: string, matcher: IdMatcher): Exclusion[] {
  const out: Exclusion[] = [];
  for (const m of maskedBlock.matchAll(/Esclude:\s*([^\n|]*)/g)) {
    const body = m[1] ?? "";
    const split = /\bfas[ei]\b/i.exec(body);
    const idPart = split ? body.slice(0, split.index) : body;
    const phasePart = split ? body.slice(split.index + split[0].length) : "";
    const ids = uniqSorted(matcher.find(idPart).map((t) => t.id));
    const phases = phasePart
      .split(/[\s,;]+/)
      .map((p) => p.replace(/[.]+$/, ""))
      .filter((p) => p.length > 0);
    if (ids.length > 0) out.push({ ids, phases });
  }
  return out;
}

function hasMarker(maskedBlock: string, markers: readonly string[]): boolean {
  return markers.some((m) =>
    new RegExp(`(?<![A-Za-z0-9_])${escapeForRegex(m)}(?![A-Za-z0-9_])`).test(maskedBlock),
  );
}

export function parseSpecs(inputs: readonly SpecInput[], config: Config): SpecModel {
  const matcher = buildIdMatcher(config.prefixes.map((p) => p.name));
  const roleOf = new Map(config.prefixes.map((p) => [p.name, p.role] as const));
  const idCapture = `(?:\\*\\*)?(${matcher.source})(?:\\*\\*)?(?:\\s+—(?:\\s|$)|:)`;
  const tableRe = new RegExp(`^\\s*\\|\\s*(${matcher.source})\\s*\\|`);
  const headingRe = new RegExp(`^ {0,3}#{1,6}\\s+${idCapture}`);
  const paragraphRe = new RegExp(`^\\s*(?:[-*+]\\s+)?${idCapture}`);

  const definitions: Definition[] = [];
  const references: Reference[] = [];
  let frontMatterPhases: string[] | undefined;

  inputs.forEach((input, fileIndex) => {
    const lines = input.content.replace(/^\uFEFF/, "").split(/\r?\n/);
    const { masked, frontMatter } = maskLines(lines);

    if (fileIndex === 0 && frontMatter !== undefined) {
      try {
        const fm: unknown = parse(frontMatter);
        const ph = typeof fm === "object" && fm !== null ? (fm as Record<string, unknown>)["phases"] : undefined;
        if (Array.isArray(ph) && ph.every((p) => typeof p === "string")) frontMatterPhases = ph as string[];
      } catch {
        // front-matter illeggibile: nessuna fase da lì
      }
    }

    const found: Found[] = [];
    masked.forEach((line, i) => {
      const t = tableRe.exec(line);
      if (t?.[1]) return void found.push({ line: i, id: t[1], kind: "table" });
      const h = headingRe.exec(line);
      if (h?.[1]) return void found.push({ line: i, id: h[1], kind: "heading" });
      const p = paragraphRe.exec(line);
      if (p?.[1]) found.push({ line: i, id: p[1], kind: "paragraph" });
    });

    const isHeading = (i: number): boolean => /^ {0,3}#{1,6}\s/.test(masked[i] ?? "");
    const blockOf = new Array<number | undefined>(lines.length).fill(undefined);
    const ranges = found.map((f, n) => {
      let end = f.line;
      if (f.kind !== "table") {
        const nextDef = found[n + 1]?.line ?? lines.length;
        end = nextDef - 1;
        for (let i = f.line + 1; i <= end; i++) {
          if (isHeading(i)) {
            end = i - 1;
            break;
          }
        }
      }
      for (let i = f.line; i <= end; i++) blockOf[i] = n;
      return { start: f.line, end };
    });

    const refSets = found.map(() => new Set<string>());
    masked.forEach((line, i) => {
      const owner = blockOf[i];
      const ownerFound = owner === undefined ? undefined : found[owner];
      const tokens = matcher.find(line);
      tokens.forEach((tok, k) => {
        const isDefToken = ownerFound?.line === i && k === 0;
        if (isDefToken) return;
        references.push({
          id: tok.id,
          prefix: tok.prefix,
          file: input.file,
          line: i + 1,
          column: tok.index + 1,
          definitionId: ownerFound?.id,
        });
        if (owner !== undefined) refSets[owner]?.add(tok.id);
      });
    });

    found.forEach((f, n) => {
      const range = ranges[n];
      if (!range) return;
      const prefix = f.id.slice(0, f.id.indexOf("-"));
      const role = roleOf.get(prefix);
      if (!role) return;
      const text = lines.slice(range.start, range.end + 1).join("\n");
      const maskedBlock = masked.slice(range.start, range.end + 1).join("\n");
      const refs = uniqSorted([...(refSets[n] ?? [])].filter((r) => r !== f.id));
      const base = { id: f.id, prefix, file: input.file, line: f.line + 1, text, refs };

      if (role === "criterion") {
        const phase = /Fase:\s*([A-Za-z0-9_]+)/.exec(maskedBlock)?.[1] ?? config.defaultPhase;
        const c: Criterion = {
          ...base,
          role,
          phase,
          undetermined: hasMarker(maskedBlock, config.undeterminedMarkers),
        };
        definitions.push(c);
      } else if (role === "decision") {
        let status: string | undefined;
        if (f.kind === "table") {
          let head = f.line;
          while (head > 0 && (masked[head - 1] ?? "").trimStart().startsWith("|")) head--;
          const col = splitCells(lines[head] ?? "").findIndex((c) => c.toLowerCase() === "stato");
          if (col >= 0) status = splitCells(lines[f.line] ?? "")[col];
        }
        status ??= /Stato:\s*(\w+)/.exec(maskedBlock)?.[1];
        const d: Decision = { ...base, role, status, excludes: parseExcludes(maskedBlock, matcher) };
        definitions.push(d);
      } else {
        const o: OtherDefinition = { ...base, role };
        definitions.push(o);
      }
    });
  });

  return { files: inputs.map((i) => i.file), definitions, references, frontMatterPhases };
}
