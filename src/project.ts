import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { glob } from "tinyglobby";
import { loadConfig, type Config } from "./config.js";
import { MaatError } from "./errors.js";
import { loadExceptions, type Exceptions } from "./exceptions.js";
import type { SpecModel } from "./spec/model.js";
import { parseSpecs } from "./spec/parser.js";

export interface Project {
  config: Config;
  spec: SpecModel;
  exceptions: Exceptions;
  phases: string[];
}

export async function expandGlobs(root: string, patterns: readonly string[]): Promise<string[]> {
  if (patterns.length === 0) return [];
  const files = await glob([...patterns], {
    cwd: root,
    onlyFiles: true,
    ignore: ["**/node_modules/**"],
  });
  return [...new Set(files)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function readText(root: string, rel: string): string {
  try {
    return readFileSync(join(root, rel), "utf8");
  } catch (e) {
    throw new MaatError(`${rel}: lettura impossibile (${e instanceof Error ? e.message : String(e)})`, 2);
  }
}

/** Avviso se il file di risultati meno recente precede il più recente dei file indicati. */
export async function staleResultsWarning(config: Config, patterns: readonly string[], target: string): Promise<string | undefined> {
  const byTime = async (globs: readonly string[]): Promise<{ file: string; time: number }[]> =>
    (await expandGlobs(config.root, globs))
      .map((file) => ({ file, time: statSync(join(config.root, file)).mtimeMs }))
      .sort((a, b) => a.time - b.time);
  const oldest = (await byTime(config.junit))[0];
  const newest = (await byTime(patterns)).at(-1);
  if (!oldest || !newest || oldest.time >= newest.time) return undefined;
  return `${oldest.file} è più vecchio di ${newest.file}: riesegui la suite completa prima di fidarti del ${target}`;
}

export async function loadProject(configPath: string): Promise<Project> {
  const config = loadConfig(configPath);
  const specFiles = await expandGlobs(config.root, config.specs);
  if (specFiles.length === 0) {
    throw new MaatError(`config: specs: nessun file corrisponde a ${config.specs.join(", ")}`, 2);
  }
  const spec = parseSpecs(
    specFiles.map((file) => ({ file, content: readText(config.root, file) })),
    config,
  );
  const phases = config.phases ?? spec.frontMatterPhases ?? [config.defaultPhase];
  if (!phases.includes(config.defaultPhase)) {
    throw new MaatError(`config: default_phase: ${config.defaultPhase} non presente nelle fasi (${phases.join(", ")})`, 2);
  }
  return { config, spec, exceptions: loadExceptions(config.root), phases };
}
